# @takt/backend

NestJS 12 API на Express. Данные хранятся в PostgreSQL 16 через Prisma 7.10 с `@prisma/adapter-pg`. Аутентификацию обеспечивает Better Auth 1.7.29. Стек и ограничения описаны в [ADR 00](../../docs/decisions/00-repository-structure-and-tech-stack.md).

## Команды

| Команда                                   | Что делает                                               |
| ----------------------------------------- | -------------------------------------------------------- |
| `pnpm --filter @takt/backend typecheck`   | Проверка типов (перед ней выполняется `prisma generate`) |
| `pnpm --filter @takt/backend test:unit`   | Unit-тесты `*.spec.ts`, Docker не нужен                  |
| `pnpm --filter @takt/backend test:int`    | Integration-тесты `*.int-spec.ts`, нужен Docker          |
| `pnpm --filter @takt/backend test`        | Оба проекта Vitest                                       |
| `pnpm --filter @takt/backend test:coverage:pulse` | Покрытие домена Пульса unit-тестами с порогом 80%, не входит в `pnpm check` и CI |
| `pnpm --filter @takt/backend db:migrate`  | Создаёт и применяет миграцию (`prisma migrate dev`)      |
| `pnpm --filter @takt/backend db:generate` | Генерирует Prisma Client в `src/generated/prisma`        |

Один тестовый файл запускается так: `pnpm --filter @takt/backend exec vitest run --project unit src/modules/sprints/domain/sprint.spec.ts`.

## Архитектура

Бэкенд построен по DDD. Каждый bounded context живёт в своём модуле и делится на четыре слоя:

- **domain** содержит агрегаты, сущности, value objects, доменные сервисы, события и ошибки. Это чистый TypeScript: импорт NestJS, Prisma, Better Auth и `@takt/contracts` в нём запрещён. Бизнес-правила живут только здесь, и каждое правило описано документирующим unit-тестом.
- **application** содержит порты и use case'ы. Порт описывает то, что нужно use case'у от внешнего мира (репозиторий, часы, отправка письма), и объявляется как `abstract class`, который одновременно служит DI-токеном. Use case является классом с одним публичным методом `execute(command)`. Он загружает агрегаты через порты, вызывает доменную логику и сохраняет результат. Из NestJS в этом слое допустимы только `@Injectable()` и `@Inject()`.
- **infrastructure** содержит адаптеры портов: репозитории на Prisma, мапперы между строками БД и агрегатами, интеграции с Better Auth и почтой. Prisma Client импортируется только в этом слое.
- **presentation** содержит HTTP-контроллеры. Контроллер валидирует вход Zod-схемой из `@takt/contracts`, вызывает use case и превращает результат в ответ по схеме контракта. Бизнес-логики в контроллере нет.

Модуль контекста (`<context>.module.ts`) связывает порты с адаптерами через DI: `{ provide: SprintRepository, useClass: PrismaSprintRepository }`.

Зависимости направлены внутрь: `presentation → application → domain`, а `infrastructure` реализует порты из `application` и использует `domain`. Домен ни от чего не зависит. Контексты общаются через use case'ы или доменные события другого контекста, но не импортируют его `infrastructure` и не читают его таблицы.

```
apps/backend/
├── prisma/
│   ├── schema.prisma                   # все модели, включая таблицы Better Auth
│   └── migrations/
├── src/
│   ├── main.ts
│   ├── app.module.ts                   # подключает платформу и модули контекстов
│   ├── configure-app.ts                # общая HTTP-настройка для main.ts и тестов
│   ├── config/                         # платформа: Zod-схема env и AppConfig
│   ├── clock/                          # платформа: ServerClock и время запроса для e2e
│   ├── prisma/                         # платформа: PrismaModule, PrismaService и порт UnitOfWork
│   ├── health/                         # платформа: /api/health на terminus
│   ├── mail/                           # платформа со слоями: очередь и доставка писем
│   ├── jobs/                           # платформа: общий экземпляр pg-boss и задачи по расписанию
│   ├── storage/                        # платформа со слоями: порты ObjectStorage и ImageProcessor, адаптеры S3 и sharp
│   ├── common/                         # платформа: фильтры, guards, декораторы, interceptors
│   ├── shared/
│   │   └── domain/                     # shared kernel: базовая доменная ошибка, UUID v7, общие value objects
│   ├── generated/prisma/               # Prisma Client, генерируется и не коммитится
│   └── modules/
│       ├── profile/                    # bounded context: профиль, аватар, удаление аккаунта
│       ├── organizations/              # bounded context: организации, членства, приглашения, логотип
│       ├── projects/                   # bounded context: проекты, участники проекта, избранное и отметка открытия
│       ├── issues/                     # bounded context: задачи и бэклог
│       ├── notifications/              # bounded context: уведомления о событиях задач
│       ├── check-ins/                  # bounded context: ежедневные чек-ины
│       ├── pulse/                      # bounded context: Пульс активного спринта
│       └── sprints/                    # bounded context (пример)
│           ├── domain/
│           │   ├── sprint.ts                          # агрегат: состояние и инварианты
│           │   ├── sprint.spec.ts                     # документирующие unit-тесты правил
│           │   ├── sprint-goal.ts                     # value object
│           │   └── sprint.errors.ts                   # доменные ошибки
│           ├── application/
│           │   ├── ports/
│           │   │   ├── sprint.repository.ts           # abstract class и DI-токен
│           │   │   └── clock.ts
│           │   └── use-cases/
│           │       ├── start-sprint.use-case.ts
│           │       └── start-sprint.use-case.spec.ts  # unit-тест на in-memory адаптерах
│           ├── infrastructure/
│           │   ├── prisma-sprint.repository.ts        # адаптер порта на Prisma
│           │   ├── prisma-sprint.repository.int-spec.ts
│           │   └── sprint.mapper.ts                   # строка БД ↔ агрегат
│           ├── presentation/
│           │   ├── sprints.controller.ts
│           │   └── sprints.controller.int-spec.ts     # supertest через createTestApp
│           ├── testing/
│           │   └── in-memory-sprint.repository.ts     # fake порта для unit-тестов use case'ов
│           └── sprints.module.ts                      # связывает порты с адаптерами
└── test/
    ├── create-test-app.ts              # приложение для integration-тестов
    ├── global-setup.ts                 # PostgreSQL в Testcontainers и миграции
    └── setup-env.ts
```

Модули `config`, `clock`, `prisma`, `health`, `jobs` и `common` являются платформой, а не доменом, поэтому слоёв у них нет. Доменный код в них не добавляется.

Модуль `src/auth/` является единственным модулем без слоёв DDD. Он служит обвязкой Better Auth, а не доменом: правила регистрации и входа принадлежат библиотеке, и слои дали бы только пробрасывающий код. Не раскладывай `auth` по слоям и не бери его за образец для bounded context'ов. Профиль, аватар и удаление аккаунта живут в контексте `src/modules/profile/` со слоями. Он читает и меняет пользователя через собственный порт `UserProfileRepository`, а не через Better Auth, и использует из `auth` только вспомогательные функции (имя cookie сессии, проверку удалённого пользователя).

Модуль `src/mail/` является вторым исключением из правила «модули платформы без слоёв». Почта служит общим сервисом для всех контекстов, а не предметной областью, поэтому лежит рядом с `prisma` и `auth`. При этом у неё есть собственная логика (типы писем, тексты, повторы), и порты отделяют потребителей от pg-boss и SMTP, так что внутри модуль делится на `domain`, `application`, `infrastructure` и `testing`. Письма отправляются только через порт `MailQueue`: потребители вызывают `enqueue`, а прямой вызов `MailTransport` или nodemailer вне `src/mail/` запрещён. Экземпляр pg-boss почта получает из `src/jobs/` (раздел «Фоновые задания»). `MailModule.register()` без опций возвращает один и тот же объект модуля, поэтому у всех потребителей общий набор worker'ов. Решение об очереди записано в [ADR 03](../../docs/decisions/03-background-jobs-queue-on-pg-boss.md).

Модуль `src/storage/` является третьим модулем платформы со слоями внутри (`domain`, `application`, `infrastructure`, `testing`). Он хранит байты в S3-совместимом хранилище (RustFS) и не знает, кому они принадлежат. Файлы сохраняются только через порт `ObjectStorage`: права доступа проверяет контекст-потребитель до вызова порта, а `@aws-sdk/client-s3` вне `src/storage/` не импортируется. Решение записано в [ADR 06](../../docs/decisions/06-object-storage.md).

Модуль `src/storage/` содержит и порт `ImageProcessor` (адаптер на sharp): `normalizeSquareImage(input, sizePx)` приводит изображение к квадрату WebP. Аватар профиля и логотип организации используют один адаптер, а свою ошибку (`InvalidAvatarImageError`, `InvalidLogoImageError`) каждый контекст бросает сам, перехватив `InvalidImageError` из `storage/domain`.

Справочник пользователей лежит в `src/auth/user-directory.ts`: функция `createUserDirectory(prisma)` читает имя, email, аватар, язык и подтверждение email неудалённых пользователей. Контекст получает его через собственный порт (`UserDirectory` в `organizations`) и адаптер над этой функцией, поэтому не зависит от контекста `profile`. Прямое чтение таблицы `users` вне `auth` и `profile` запрещено.

Контекст `organizations` содержит агрегаты `Organization` (с членствами) и `Invitation`. Профиль обращается к нему только через экспортированные use case'ы `FindBlockingOwnershipsUseCase` и `DepartAllOrganizationsUseCase` при удалении аккаунта, а обратной зависимости нет. Об уходе участника (удаление из организации, выход, удаление аккаунта) другие контексты узнают только через реестр `MemberDepartureHandlers`: контекст регистрирует обработчик в `onModuleInit`, а `RemoveMemberUseCase`, `LeaveOrganizationUseCase` и `DepartAllOrganizationsUseCase` вызывают `notify` внутри своего `unitOfWork.run`, поэтому ошибка обработчика откатывает уход. Событие `MemberDeparture` несёт `organizationId`, `membershipIds` и `userIds` тех же участников в том же порядке: контексты, которые хранят пользователя, а не членство (`issues` с исполнителем задачи), читают `userIds`. Организация, которую удаление аккаунта помечает удалённой, обработчикам не передаётся. Для других контекстов есть два чтения без проверки членства, и у них нет маршрутов: `ListActiveMembersUseCase` отдаёт активных участников неудалённой организации, а `ListOrganizationSettingsUseCase` настройки неудалённых организаций по списку идентификаторов.

Контекст `projects` содержит агрегаты `Project` (с участниками) и `ProjectUserState` (избранное и время открытия одним участником организации). Список проектов читает read model `ProjectListQuery`. Проект адресуется ключом внутри организации из адреса (`/api/organizations/:orgId/projects/:projectKey`), а не UUID. Репозиторий ищет проект по паре `(organizationId из guard'а, key)`, поэтому ключ проекта другой организации и ключ неверного формата (`project-key-param.ts`) дают `404 PROJECT_NOT_FOUND`. Контекст не импортирует домен `organizations`: право создавать проект он читает через порт `ProjectCreationSettings`. Маршрут конкретного проекта помечается `@ProjectRoute()`, а право действия задаётся `@RequireProjectPermission`. Участников, ушедших из организации, снимает с проектов `RemoveDepartedMembersUseCase`, который `ProjectsModule` регистрирует в `MemberDepartureHandlers`. Об удалении участника из проекта и о понижении до Viewer другие контексты узнают через реестр `ProjectMemberExitHandlers` (`projects/application`) с событием `{ organizationId, projectId, userIds }`: `RemoveProjectMemberUseCase` и `ChangeProjectMemberUseCase` (только при новой роли Viewer) вызывают `notify` внутри своего `unitOfWork.run`, поэтому ошибка обработчика откатывает действие. `RemoveDepartedMembersUseCase` реестр не уведомляет, потому что уход из организации уже передан через `MemberDepartureHandlers`. `ProjectsModule` экспортирует `ResolveProjectAccessUseCase`, `CheckProjectAssigneeUseCase`, `FilterProjectMembersUseCase`, `LockProjectUseCase` и `ProjectMemberExitHandlers`, чтобы маршруты других контекстов могли использовать `@ProjectRoute()` и `@RequireProjectPermission`: модуль такого контекста импортирует `ProjectsModule` и `OrganizationsModule`. Ещё он экспортирует `ListVisibleProjectsUseCase`: неархивные проекты организации в порядке списка проектов участника. Это единственное место с правилом, какие проекты попадают на главную организации. Явных участников проекта с заданным правом по имени отдаёт `ListProjectMembersWithPermissionUseCase`, тоже экспортированный: право считает `ProjectAccess` по роли в организации и участию в проекте, поэтому Admin с ролью Viewer в проекте имеет права Lead, а Owner и Admin вне проекта в список не попадают. Кто спрашивает, этот use case не проверяет: участников организации он читает через `ListActiveMembersUseCase`, а доступ проверяет вызывающий. Ключи неархивных проектов по списку идентификаторов отдаёт `ListProjectKeysUseCase`, тоже без проверки прав и только для фоновой работы.

Исполнитель задачи (`assignee_id`) всегда является явным участником проекта с ролью Lead или Member. Право проверяет `CheckProjectAssigneeUseCase` при записи (его вызывает адаптер `ProjectsAssigneePolicy`), а потерю права обрабатывает `ReleaseAssigneesUseCase`, который `IssuesModule` регистрирует в `onModuleInit` в `MemberDepartureHandlers` (все задачи организации) и в `ProjectMemberExitHandlers` (задачи проекта). Комментарий задачи (агрегат `Comment`, value object `CommentBody`) узнаёт об участниках через порт `IssueParticipants` (`projectMembersAmong`, `activeMembersAmong`), а не читает `project_members` и `memberships`: адаптер `ContextIssueParticipants` вызывает `FilterProjectMembersUseCase` контекста `projects` (явные участники проекта любой роли с активным членством, Owner вне проекта не в счёте) и `FindActiveMembershipUseCase` контекста `organizations`. Править и удалять комментарий может только автор.

Блокировки идут от строки, на которую ссылаются, к строке, которая ссылается. Изменение задачи берёт «проект `FOR SHARE` → эпик `FOR SHARE` → задача `FOR UPDATE`», причём проект блокируется, только когда запрос назначает исполнителя, а эпик только когда запрос задаёт эпик. Если `PATCH` содержит статус, отличный от `done`, то изменение берёт ещё и строку `issue_counters`, и порядок становится «проект → `issue_counters` → эпик → задача»: под этой блокировкой задача завершённого спринта, которая выходит из Done, переходит на верх бэклога. Блокировка задачи (`BlockIssueUseCase`) всегда начинает с «проект `FOR SHARE`» через порт `ProjectLock`: запись истории ссылается на строку проекта, а снятие участника держит проект `FOR UPDATE` и ждёт строки задач, поэтому без этой блокировки они ждали бы друг друга. Когда в запросе указана блокирующая задача, она берёт «проект `FOR SHARE` → `issue_counters` проекта → блокирующая задача `FOR SHARE` → задача `FOR UPDATE`», потому что старт и завершение спринта блокируют строки задач спринта в порядке ранга, и без строки счётчика они могли бы ждать друг друга. Без блокирующей задачи блокируется только одна строка задачи, поэтому `issue_counters` не берётся. Удаление задачи берёт «`issue_counters` проекта → задача → зависимые строки (дочерние и заблокированные задачи)», а снятие участника берёт строку проекта раньше строк задач, поэтому оно не блокируется взаимно с изменением, которое назначает исполнителя. Перемещение задачи на доске (`MoveIssueOnBoardUseCase`) берёт «проект `FOR SHARE` → задача `FOR UPDATE`»: проект блокирует порт `ProjectLock` через `LockProjectUseCase` контекста `projects`, потому что запись истории ссылается на строку проекта и без этой блокировки перемещение и снятие участника блокируют друг друга взаимно. Блокировка `issue_counters` ставит удаления проекта в очередь, так что две задачи, блокирующие друг друга, не ждут друг друга. Старт спринта (`StartSprintUseCase`) берёт «`issue_counters` проекта → строка спринта `FOR NO KEY UPDATE` → строки задач спринта `FOR UPDATE`» (последнее делает `listSprintIssues`): перенос и удаление задачи берут ту же строку счётчика раньше строки задачи и читают спринт без блокировки, поэтому они идут со стартом по очереди и видят спринт либо запланированным (задача попадает в коммит или не попадает в него), либо активным (запись в `sprint_scope_changes`). Перенос в завершённый спринт даёт `409 SPRINT_NOT_PLANNED`. Изменение оценки `issue_counters` не берёт: оно блокирует строку задачи, и если старт уже держит её, ждёт его фиксации, видит активный спринт и пишет запись журнала, а если строку взяло изменение, старт ждёт и читает новую оценку в снапшот, поэтому изменение оценки не теряется. Запись журнала ссылается на строку спринта только для уже зафиксированного активного спринта, поэтому взаимной блокировки нет. Код, который меняет статус спринта или `outcome` записей, обязан брать тот же порядок «`issue_counters` → спринт → строки задач». Завершение спринта (`CompleteSprintUseCase`) берёт перед этим ещё и строку проекта `FOR SHARE`: «проект → `issue_counters` → спринт → строки задач». Новый спринт, в который завершение переносит задачи, ссылается на строку проекта, а снятие участника держит проект `FOR UPDATE` и ждёт строки задач, поэтому без этой блокировки они ждали бы друг друга. Итоговый Пульс завершение считает через `SprintPulseGateway` после блокировки строк задач и проверки, что спринт активен, и до переноса незакрытых задач: он видит то же состояние задач, что и выполненные SP, только читает и новых блокировок не берёт, а ошибка расчёта отменяет всё завершение. Строка спринта берётся `FOR NO KEY UPDATE`, а не `FOR UPDATE`: изменение оценки держит строку задачи и вставляет запись журнала, которая берёт `FOR KEY SHARE` на строку спринта. Этот режим совместим с `FOR NO KEY UPDATE`, а два завершения и два старта по-прежнему идут по очереди. Перемещение по доске читает спринт без блокировки: если первым взяло строку задачи оно, завершение ждёт его и читает новый статус, а если первым было завершение, перемещение ждёт строку задачи и получает `ISSUE_NOT_ON_BOARD`. Правило «один активный спринт в проекте» защищает ещё и частичный уникальный индекс `sprints_one_active_per_project`: `PrismaSprintRepository.saveStart` переводит его нарушение (`P2002`) в `ActiveSprintExistsError`. Контекст `sprints` получает блокировку бэклога и задачи спринта от `issues` через реестр `SprintIssuesGateway` (`IssuesModule` привязывает источник в `onModuleInit`), а таблицу `sprint_issues` пишет и читает только он. Добавление и правка комментария берут «проект `FOR SHARE` → задача `FOR SHARE`»: проект блокирует проверка упоминаний (`IssueParticipants.projectMembersAmong`), а задачу после неё `IssueRepository.findAssigneeForShare`. Поэтому комментарий ждёт идущее удаление задачи и получает `ISSUE_NOT_FOUND`, а удаление ждёт комментарий, и уведомление об удалённой задаче не остаётся. Правка комментария берёт перед этим строку комментария `FOR UPDATE`. Вставка уведомления берёт `FOR KEY SHARE` на проект и двух пользователей: проект и автора уже держит запись истории или комментария той же транзакции, а удаление аккаунта меняет строку пользователя последним шагом. Чек-ин с задачами берёт «проект `FOR SHARE` → `issue_counters` `FOR UPDATE` → `FOR KEY SHARE` на спринт и пользователя (вставка чек-ина) → строки задач `FOR UPDATE`» (`LockBacklogUseCase` и `BlockSprintIssuesUseCase`). Поэтому он идёт по очереди со снятием участника на строке проекта, а со стартом и завершением спринта, удалением задачи и другим чек-ином на строке счётчика, так что порядок задач в запросе не важен. Спринт читается после захвата счётчика, и чек-ин, дождавшийся завершения, получает `SPRINT_NOT_ACTIVE`. Новый код, который меняет задачи и участников, соблюдает тот же порядок.

Главная организации читает активные спринты маршрутом `GET /api/organizations/:orgId/active-sprints` контекста `sprints`. `GetActiveSprintCardsUseCase` берёт видимые проекты через порт `VisibleProjects` (адаптер над `ListVisibleProjectsUseCase`), поэтому порядок карточек совпадает с порядком списка проектов. Пульс всех карточек он получает одним вызовом `SprintPulseGateway`, а спринт, завершённый между чтениями, карточки не имеет. `SprintsModule` экспортирует `ListActiveSprintsUseCase`: активные спринты перечисленных проектов без проверки прав, поэтому вызывающий передаёт только видимые пользователю проекты. Ещё он экспортирует `ListAllActiveSprintsUseCase` с активными спринтами всех организаций: он нужен только фоновой работе, и маршрутам его вызывать нельзя.

Второй раздел главной, «Мои задачи», отдаёт маршрут `GET /api/organizations/:orgId/my-issues` контекста `issues`. `ListMyIssuesUseCase` берёт видимые проекты через собственный порт `VisibleProjects`, незакрытые задачи пользователя через read model `MyIssuesQuery`, а активные спринты через `BacklogSprints.activeSprints`. Порядок задач (активный спринт, приоритет, время изменения) задаёт use case, а не SQL.

Контекст `issues` содержит агрегат `Issue`, value objects `IssueTitle`, `StoryPoints` и `BacklogRank`, а бэклог читает read model `BacklogQuery`. Номер задачи выдаёт порт `IssueNumberSequence` через таблицу счётчиков `issue_counters` и один запрос `INSERT ... ON CONFLICT ... RETURNING`: блокировка строки счётчика выстраивает создания задач проекта в очередь, поэтому она защищает и номер, и ранг в конце бэклога. Перестановка и создание задачи берут блокировку строки `issue_counters` проекта, ранги проекта уникальны (уникальный индекс `(project_id, backlog_rank)`), а `BacklogRank.between` никогда не возвращает ранг, оканчивающийся на `0`. Номер не выдаётся повторно, счётчик только растёт. Домен `issues` не импортирует домен `projects`: use case получает идентификаторы проекта примитивами из `ResolvedProjectAccess`. Ранг `BacklogRank` сравнивается по кодам символов, поэтому запросы по рангу сортируют `COLLATE "C"` через `$queryRaw`, а `orderBy` Prisma для ранга не используется.

История задачи хранится в таблице `activity_events` (сущность ACTIVITY_EVENT из PRD §8: организация, проект, задача, автор, тип, `payload`, время), которую пишет и читает только контекст `issues`. Записывает события порт `IssueActivityLog` (`append`), а читает read model `IssueHistoryQuery` и `GetIssueHistoryUseCase` (маршрут `GET .../issues/:issueRef/history` с правом `view`). Изменение задачи пишет событие в той же транзакции: `Issue.apply` возвращает список `IssueChange` только для полей с новым значением, а `CreateIssueUseCase`, `UpdateIssueUseCase` и `ReleaseAssigneesUseCase` превращают их в `IssueEvent` и вызывают `append` внутри своего `unitOfWork.run`, поэтому откат изменения убирает и запись. Эпик и метки хранятся в `payload` снимками на момент изменения, исполнитель только идентификатором, а имя читается при выдаче. Адаптер разбирает `payload` строго и бросает ошибку на неизвестный вид. Какие задачи пользователь передвигал в заданный день, отвечает `ListIssuesMovedByUserUseCase` (его экспортирует `IssuesModule`): порт `StatusChangesQuery` отдаёт смены статуса автора в проекте за окно в UTC, а use case оставляет события дня организации и даёт одну строку на задачу в порядке последней смены. Перестановка в бэклоге и комментарии события не пишут. Новый тип события добавляется в `IssueEventTypes` без новой таблицы и нового порта. События `issue_blocked` (причина и снимок блокирующей задачи `{ id, key, title }` или `null`), `issue_unblocked` и `issue_deleted` (пустой `payload`) пишут `BlockIssueUseCase` (`issue_blocked` пишет ещё `BlockSprintIssuesUseCase`), `UnblockIssueUseCase` и `DeleteIssueUseCase`. Блокировка меняется отдельными маршрутами `PUT` и `DELETE .../issues/:issueRef/blocker`, а не `PATCH`.

Удаление задачи мягкое: строка `issues` получает `deleted_at` и остаётся со своим рангом и номером. Чтения задач (`findInProject`, `findByRefForUpdate`, `findAssigneeForShare`, `findEpicForShare`, `findIdByRef`, `findBlockingIssueForShare`, `FindIssueRefsUseCase`, `hasChildren`, `releaseAssignees`, `PrismaBacklogQuery`, `PrismaBoardQuery`, `PrismaIssueDetailQuery`, `PrismaMyIssuesQuery`, `PrismaStatusChangesQuery`) фильтруют `deleted_at IS NULL`, поэтому изменение, перестановка, якорь, эпик, комментарии, история и блокировка удалённой задачи дают «не найдено». Исключения: запросы рангов (`firstBacklogRank`, `lastBacklogRank`, `nextBacklogRank`) и `findEpicSummaries` видят удалённые строки, иначе ранг удалённой строки нарушит уникальный индекс, а снимок удаляемого эпика не прочитается. Ещё одним исключением является `PrismaSprintIssuesQuery.issueRefs`, потому что журнал скоупа спринта называет и удалённые задачи и помечает их удалёнными. Новое чтение задачи обязано добавить тот же фильтр. Последствия удаления (`detachChildren` снимает эпик у дочерних задач, `clearBlockingLinks` снимает ссылки блокировки) выполняет `DeleteIssueUseCase` в той же транзакции и пишет по событию на каждую затронутую задачу с автором удаления. События `MemberDeparture` и `ProjectMemberExit` несут обязательное поле `actorUserId` (тот, кто удалил или понизил участника, либо сам участник при выходе и удалении аккаунта), и `ReleaseAssigneesUseCase` записывает его автором автоматического снятия исполнителя. `IssueRepository.releaseAssignees` возвращает снятые назначения одним запросом `UPDATE ... FROM (SELECT ... FOR UPDATE) ... RETURNING`.

Контекст `notifications` содержит агрегат `Notification` с производным классом на каждый вид (`NotificationTypes`) и доменный сервис `NotificationComposer`. Все правила о том, кому и о чём сообщить, живут только в нём: автор действия не получает уведомления, а одно действие даёт человеку не больше одного уведомления. Таблицу `notifications` пишет и читает только этот контекст. У неё нет FK на задачу и комментарий, потому что `entity_id` полиморфный, а удаление задач и комментариев мягкое.

О действиях над задачами `notifications` узнаёт только через реестр `IssueActionHandlers` (`issues/application`), устроенный как `MemberDepartureHandlers`: `NotificationsModule` регистрирует обработчик в `onModuleInit`, а use case контекста `issues` вызывает `notify` внутри своего `unitOfWork.run` после записи истории, поэтому откат действия убирает уведомления, а ошибка записи уведомления откатывает действие. Событие описывает действие целиком, а не отдельное поле. Событие `issueChanged` отправляют `UpdateIssueUseCase` и `MoveIssueOnBoardUseCase`, только когда назначен новый исполнитель или сменился статус, событие `commentAdded` отправляет `AddCommentUseCase`, а `mentionsAdded` отправляет `EditCommentUseCase`, только когда правка упомянула новых участников. Удаление тоже является действием: `DeleteIssueUseCase` отправляет `issueDeleted`, а `DeleteCommentUseCase` отправляет `commentDeleted`. Новый вид действия добавляется в тип `IssueAction` и в `onIssueAction` модуля `notifications`, который переводит действия в доменные классы этого контекста. Если действие создаёт уведомления, то для него нужны ещё производный класс `NotifiableAction` и правило в `NotificationComposer`. Контекст `issues` об уведомлениях не знает.

Уведомления удаляются физически и только через `RemoveNotificationsUseCase`: по `issueDeleted` уходят все уведомления задачи, по `commentDeleted` уведомления комментария. Об уходе участника из организации контекст узнаёт через `MemberDepartureHandlers` и в транзакции ухода удаляет уведомления ушедших в этой организации. Все групповые изменения строк `notifications` («прочитать все» и удаления) блокируют их подзапросом `ORDER BY id FOR UPDATE`, иначе два таких изменения могут заблокировать друг друга взаимно.

Уведомления читают маршруты `/api/organizations/:orgId/notifications`. Список и число непрочитанных строятся по одному условию «получатель, организация, видимые проекты», а видимые проекты даёт порт `VisibleProjects` над `ListVisibleProjectsUseCase`. Номер и текущее название задачи читает порт `IssueRefs` над `FindIssueRefsUseCase` контекста `issues`, автора порт `NotificationUsers`. Чтение блокировок не берёт.

Контекст `check-ins` содержит агрегат `CheckIn` (value objects `CheckInText` и `Confidence`). `CheckIn.send` принимает отчёт только в активном спринте и в рабочий день организации, а дату берёт из `WorkingCalendar.dayOf(now)`; даты спринта значения не имеют. Правила проверяются в порядке «спринт найден → спринт активен → день рабочий → чек-ин ещё не отправлен». Один чек-ин на пару «спринт, пользователь» в день защищает уникальный индекс `check_ins (sprint_id, user_id, date)`: `PrismaCheckInRepository` переводит `P2002` в `CheckInAlreadySentError`, поэтому отправка без задач делает одну вставку без `UnitOfWork` и без предварительного чтения. Чек-ин называет до 10 заблокированных задач (value object `LinkedIssues`, колонка `linked_issue_ids` в порядке выбора), и тогда `CheckIn.send` требует текст блокеров, который становится причиной блокировки. Такую отправку `SendCheckInUseCase` выполняет одной транзакцией `UnitOfWork`: `CheckInIssues.hold` (проект и счётчик задач), чтение спринта и правила, вставка чек-ина, `CheckInIssues.block`. Отказы идут в порядке «спринт → рабочий день → повторная отправка → недоступные задачи», а ошибка блокировки откатывает вставку. Задача недоступна, если она удалена, лежит вне этого спринта или в статусе `done`: ответ `409 CHECK_IN_ISSUES_UNAVAILABLE` с `details.issueIds` называет все такие задачи, и ни одна не блокируется. Уже заблокированная задача связывается с чек-ином, а её блокировка и история не меняются (`Issue.blockIfFree`). Ответы чек-ина называют связанные задачи текущими названиями через `CheckInIssues.refs`, а удалённая задача из них пропадает. Чек-ин хранит пользователя, а не членство, и не подписан на `MemberDepartureHandlers` и `ProjectMemberExitHandlers`, поэтому уход участника его не удаляет. Другие контексты `check-ins` читает только через порты над их use case'ами: `CheckInSprints` над `GetSprintUseCase` и `ListActiveSprintsUseCase`, `OrganizationCalendar` над `GetOrganizationUseCase`, `CheckInProjects` над `ListVisibleProjectsUseCase` и `ResolveProjectAccessUseCase`, `MovedIssues` над `ListIssuesMovedByUserUseCase`, `CheckInIssues` над `LockBacklogUseCase`, `BlockSprintIssuesUseCase` и `FindIssueRefsUseCase`. Обратных зависимостей нет: от `check-ins` зависит только `pulse`, который читает уверенность спринта через `ListSprintConfidenceUseCase`. Маршруты чек-ина адресуются спринтом (`.../sprints/:sprintId/check-ins`) и требуют права `check_in`, кроме дайджеста команды. `GET .../check-ins` требует только `view`, поэтому его читает и Viewer, и отдаёт `GetCheckInDigestUseCase`: чек-ины за сегодня в порядке отправки, непрошедших, среднюю уверенность и тренд по дням, только для активного спринта (`409 SPRINT_NOT_ACTIVE`). В нерабочий день списки и средняя пусты, а тренд остаётся. Непрошедшими считаются участники проекта с правом `check_in` (`CheckInProjects.listExpected` над `ListProjectMembersWithPermissionUseCase`) без чек-ина за сегодня, а авторов читает порт `CheckInUsers` над `createUserDirectory`: чек-ин удалённого аккаунта остаётся с пустым автором. Среднюю считает `AverageConfidence`, а дни тренда `ConfidenceTrend`: от первого чек-ина спринта до сегодня, рабочие дни и дни с чек-инами. Можно ли отправить чек-ин сейчас, решает сервер: `GET .../check-ins/mine` отдаёт `canCheckIn` (правило `CheckIn.isOpen` и отсутствие своего чек-ина за сегодня) вместе с чек-ином за сегодня. `GET .../check-ins/draft` отдаёт задачи, которые пользователь передвигал за прошлый рабочий день (`GetCheckInDraftUseCase`). Главная читает состояние чек-инов маршрутом `GET /api/organizations/:orgId/check-ins/today`: `ListTodayCheckInsUseCase` берёт активные спринты видимых проектов с правом `check_in` и отдаёт `sent` или `available`, а в нерабочий день доступных для отправки спринтов в ответе нет.

Контекст `pulse` считает Пульс активного спринта: индекс от 0 до 100 и зону. Он отдаёт их маршрутом `GET .../sprints/:sprintId/pulse` с правом `view` вместе с составом индекса (`components`) и причинами снижения (`reasons`). Индекс для этого ответа считается при каждом запросе без транзакции и блокировок. Прошлые значения `pulse` хранит в своей таблице `pulse_snapshots`, и из них вместе с текущим индексом строится поле `cardiogram` того же ответа. Ни один контекст не импортирует `pulse`: контекст `sprints` получает индекс и зону через `SprintPulseGateway` (`sprints/application`), а `PulseModule` привязывает к нему источник `PulseSprintReadings` в `onModuleInit`, как `IssuesModule` привязывает `SprintIssuesGateway`. Источник вызывает `MeasureSprintPulsesUseCase`: он читает календарь организации один раз, считает каждый спринт тем же `SprintPulseMeter` и не возвращает неактивный спринт. Прав он не проверяет, а собственный тип `sprints` для индекса и зоны называется `SprintPulseReading`. Формулу держит `SprintPulse.measure`, а веса и пороги `PulseConfig`. Чужие данные читают порты: `PulseSprints` над `GetSprintUseCase` и `GetSprintScopeUseCase`, `PulseIssues` над `ListSprintWorkUseCase`, `PulseCheckIns` над `ListSprintConfidenceUseCase`, `PulseParticipants` над `ListProjectMembersWithPermissionUseCase`, а `OrganizationCalendar` над `GetOrganizationUseCase`. Эти use case'ы прав не проверяют, поэтому `GetSprintPulseUseCase` сначала убеждается, что спринт принадлежит проекту (`404 SPRINT_NOT_FOUND`) и активен (`409 SPRINT_NOT_ACTIVE`). Факты спринта читает и передаёт в формулу `SprintPulseMeter` (`pulse/application`): его вызывают и запрос страницы, и дневной снапшот, поэтому их индексы считает один код.

Дневной снапшот Пульса делает задача `pulse-snapshots`: она запускается каждые 15 минут и вызывает `TakePulseSnapshotsUseCase`. Снапшот нужен, когда `PulseSnapshot.isDue` истинно: в поясе организации идёт рабочий день и наступило 18:00 (`PulseConfig.snapshotHour`). Дата снапшота равна сегодняшнему дню организации, поэтому после простоя он берётся в тот же день с текущим состоянием спринта, а после полуночи прошедший день не восстанавливается. Один снапшот на спринт и день защищает уникальный ключ `(sprint_id, date)`, а `PulseSnapshots.add` при конфликте ничего не делает. После расчёта задача читает спринт ещё раз и пропускает его, если он уже не активен: завершение в одной транзакции меняет статус и уносит незакрытые задачи, поэтому расчёт, после которого спринт всё ещё активен, не видел завершения. Задача берёт активные спринты неархивных проектов неудалённых организаций: порт `PulseSprints.listActive` над `ListAllActiveSprintsUseCase`, `PulseProjects` над `ListProjectKeysUseCase` и `OrganizationCalendar.ofAll` над `ListOrganizationSettingsUseCase`. Ошибка одного спринта не останавливает остальные: use case возвращает её в `failures`, `PulseSnapshotsJob` (`pulse/infrastructure`) пишет её в журнал с идентификатором спринта, а следующий запуск повторяет попытку.

Integration-тест задачи (`pulse-snapshots.job.int-spec.ts`) берёт даты 2038 года, потому что задача читает спринты всей общей тестовой базы: снапшоты чужих тестовых спринтов тогда датированы позже любого дня, на который эти тесты смотрят.

Состав индекса содержит все пять компонентов в порядке «темп, скоуп, блокеры и застой, нагрузка, самочувствие» со значением и долей веса. Веса компонентов с данными в сумме дают 1, а у компонента без данных значения и веса нет. Причину строит сам компонент из своих фактов методом `PulseComponent.reason`, а отбирает `SprintPulse`: в список попадают компоненты с потерей `вес × (1 − значение)` больше 0,03, не более трёх, по убыванию потери, а при равной потере в порядке компонентов. Потеря считается с весом до нормализации, поэтому темп в начале спринта участвует с половиной веса. Самочувствие объясняется уверенностью или участием, смотря что отняло больше, а при равенстве уверенностью. «Блокеры и застой» называет все застрявшие задачи в работе (сначала заблокированные, затем по номеру), а «Нагрузка» только число людей и лимит, без идентификаторов и имён. Тексты причин составляет фронтенд, ключ задачи собирает `presentation/pulse.mapper.ts`.

Задача в `in_progress` или `review` стоит без движения, когда после дня смены статуса наступило больше 2 рабочих дней, включая сегодняшний. Правило `StaleIssueRule` лежит в `issues/domain`, потому что его возьмёт и доска из `add-issue-aging`, а копия в `pulse` разошлась бы с ней. Порог открыт как `StaleIssueRule.MAX_QUIET_WORKING_DAYS`: `pulse` получает его полем `quietDays` порта `PulseIssues` и называет в причине, а в `PulseConfig` копии порога нет. Время смены хранится в `issues.status_changed_at`: его задаёт `Issue.create`, а `Issue.apply` обновляет только при настоящей смене статуса. У колонки нет `DEFAULT`, поэтому прямая вставка задачи в тесте передаёт это поле.

### Доменная модель

- Агрегат защищает свои инварианты сам: состояние меняется только методами с доменными именами (`sprint.start(now)`, а не `sprint.status = 'active'`), и некорректный переход бросает доменную ошибку.
- Сущности и value objects описываются классами с методами, а не интерфейсами, типами-объединениями и отдельными функциями над ними. Поведение объекта живёт в его методах, а проверка данных выполняется в конструкторе или фабричном методе.
- Варианты одного понятия оформляются абстрактным базовым классом и производными классами, а дискриминатор вариантов задаётся `enum`.
- Value object неизменяем и проверяет себя при создании.
- Агрегат создаётся фабричным методом (`Sprint.plan(...)`), а восстанавливается из БД отдельным методом (`Sprint.restore(...)`), который инварианты создания не проверяет.
- Текущее время и идентификаторы передаются в домен параметрами или приходят через порты, чтобы тесты были детерминированными.
- Время читается только через порт `Clock`, а не через `new Date()` или `Date.now()` в коде use case'ов и адаптеров. Адаптер `Clock` каждого контекста берёт время из `ServerClock` (раздел «Время сервера»).
- Доменные ошибки наследуют базовую ошибку из `shared/domain` и не знают об HTTP. В HTTP-статусы и формат `apiErrorSchema` их переводит фильтр исключений слоя presentation.
- Термины в коде совпадают с глоссарием PRD.

### Рабочие дни

Расчёт дней организации живёт в `shared/domain` и общий для всех контекстов. `CalendarDate` является днём без времени (`isoWeekday` равен 1 для понедельника и 7 для воскресенья), а `WorkingDays` непустым набором дней недели. `WorkingCalendar` объединяет часовой пояс и рабочие дни организации: `dayOf(moment)` даёт календарный день в этом поясе (поэтому `dayOf(now)` является сегодняшним днём), `isWorkingDay(day)` проверяет день недели, а `previousWorkingDay(day)` возвращает ближайший рабочий день раньше `day`, а `countWorkingDays(from, to)` считает рабочие дни отрезка вместе с его концами. Момент переводится в день, а границы суток не вычисляются, поэтому перевод часов не требует особого кода. Новый расчёт с рабочими днями добавляется сюда, а не копируется в контекст.

### Use case'ы и транзакции

- Один use case соответствует одному действию пользователя или системы.
- Use case принимает команду (простой объект) и возвращает доменный объект или примитив. В формат контракта результат переводит контроллер.
- Если use case меняет несколько агрегатов атомарно, транзакция оформляется портом (например, `UnitOfWork`), а не вызовом Prisma внутри use case'а.
- Проверку прав (членство в организации, роль в проекте) выполняют guards и use case через порты, а не контроллер вручную.
- Маршрут с данными организации помечается `@OrganizationRoute()`. Декоратор подключает `OrganizationAccessGuard`: он ищет активное членство пользователя в организации из `:orgId` и отвечает `404` при его отсутствии, а `@RequireRoles` сужает допустимые роли. Новый маршрут без этой пометки не может читать данные организации, и тест изоляции в `tenant-isolation.int-spec.ts` должен включать каждый такой маршрут.
- Порт `UnitOfWork` (`src/prisma/unit-of-work.ts`, адаптер `PrismaUnitOfWork`) выполняет несколько записей одной транзакцией: `unitOfWork.run(async () => { ... })`. Транзакционный клиент передаётся через `AsyncLocalStorage`, а не параметрами, поэтому репозитории должны обращаться к базе только через геттер `PrismaService.db`, который внутри `run` возвращает клиент транзакции, а вне её обычный клиент. Прямое использование `prisma.<model>` в адаптерах обходит транзакцию. Внутри `run` нет сетевых вызовов: письма и файлы ставятся в очередь и пишутся после фиксации. Для тестов use case'ов есть `ImmediateUnitOfWork` в `organizations/testing`.

## Время сервера

Единственный источник текущего времени продукта находится в `src/clock/`: `ServerClock` из глобального `ClockModule`. Новый адаптер порта `Clock` получает `ServerClock` через конструктор и возвращает `serverClock.now()`, а не `new Date()`. Автоматической проверки этого правила нет.

В тестовом режиме времени запрос с заголовком `X-Takt-Now` (момент ISO 8601 в UTC, например `2027-01-04T09:00:00Z`) видит этот момент как текущий. Время неподвижно и действует только на этот запрос, а другое значение заголовка даёт `400`. Режим включает переменная `E2E_CLOCK=true`, которую задаёт только Playwright. По умолчанию она равна `false`, и тогда заголовок никто не читает. С `NODE_ENV=production` и `E2E_CLOCK=true` бэкенд не запускается. В integration-тестах режим включает `createTestApp({ e2eClock: true })`.

Заданное время не видит следующий код, и он всегда работает по реальному времени:

| Код                                                                | Почему                                                              |
| ------------------------------------------------------------------ | ------------------------------------------------------------------- |
| Better Auth: сессии, токены подтверждения и сброса, его лимиты     | Библиотека читает `Date` сама, а её маршруты подключены до middleware |
| `LoginAttemptLimiter`, `ThrottlerGuard`                            | Лимиты защищают процесс и не являются датами продукта               |
| pg-boss, доставка писем и задачи по расписанию                     | Воркер работает вне запроса                                         |
| `DEFAULT now()`, `@updatedAt`, `now()` в SQL                       | Метку ставит база данных или Prisma, а не порт `Clock`              |

Из этой границы следуют два правила:

- **Правило 24 часов.** Удаление аккаунта без пароля сравнивает время порта `Clock` со временем создания сессии, которое ставит Better Auth. С заданным временем эта разница не имеет смысла, поэтому e2e не проверяет это правило с заданным временем. Его проверяют unit- и integration-тесты.
- **Фоновые задания.** Если заданию нужна дата продукта, use case вычисляет её в запросе и передаёт в данных задания. Само задание заданного времени не видит.

## Фоновые задания

Модуль `src/jobs/` владеет единственным экземпляром pg-boss и запускает задачи по расписанию. Решение записано в [ADR 07](../../docs/decisions/07-shared-pg-boss-and-daily-job-scheduler.md).

- `PgBossConnection.started()` лениво запускает pg-boss и всегда возвращает один и тот же промис. Останавливает экземпляр только этот класс. Очередь получает экземпляр через DI: свой порт и адаптер остаются в модуле-потребителе, а вызов pg-boss вне адаптеров запрещён.
- Пул общий и содержит 15 соединений: 10 worker'ов почты, 2 ежедневные задачи и 3 соединения на постановку в очередь и обслуживание. Изменение, которое добавляет worker'ов, увеличивает это число.
- Задача по расписанию регистрируется через порт `JobScheduler` в `onModuleInit` модуля контекста: `register({ name, cron, run })`, cron задаётся в UTC. `run` вызывает use case и должен быть безопасен для повтора. Повторное имя останавливает запуск приложения.
- `PgBossJobScheduler` делает две повторные попытки через 60 секунд, а после простоя сервера выполняет пропущенную задачу один раз. Если задачу переименовать или удалить, её старую строку расписания надо снять через `unschedule`.
- `createTestApp` подменяет порт на `ManualJobScheduler`. Тест выполняет задачу вызовом `run(name)`, а нужное время задаёт через `serverClock.runAt`.
- Сейчас по расписанию работают две задачи:
  - `expire-invitations` (каждый день в 03:00 UTC) сохраняет статус `expired` приглашениям с прошедшим сроком;
  - `pulse-snapshots` (каждые 15 минут) сохраняет дневные снапшоты Пульса активных спринтов (раздел «Архитектура»).

## Соглашения NestJS

- Пакет использует ESM, поэтому относительные импорты заканчиваются на `.js`.
- Классы, которые внедряются через DI, импортируются обычным `import`, а не `import type`. Иначе TypeScript вырежет импорт и метаданные потеряют ссылку на класс. Поэтому правило `consistent-type-imports` для бэкенда выключено.
- Вход валидируется Zod-схемами из `@takt/contracts`: `@Body({ schema: createSprintRequestSchema })`. Глобальный `StandardSchemaValidationPipe` подключён в `configure-app.ts`. class-validator и DTO-классы не используются.
- Ответ описывается для Swagger через `@ApiOkResponse({ standardSchema: sprintResponseSchema })`.
- Конфигурация читается только через `AppConfig`. Новая переменная окружения добавляется в Zod-схему `src/config/env.ts` и в `.env.example`. Прямое чтение `process.env` в коде запрещено.
- Логи пишутся через `nestjs-pino`, `console.log` не используется.
- Маршруты получают префикс `/api` глобально.

## Prisma

- Все модели, включая таблицы Better Auth, описываются в `prisma/schema.prisma`. Схема меняется только вместе с миграцией, созданной `db:migrate`. Готовые миграции не редактируются.
- Идентификаторы генерируются как UUID v7 в коде, а не базой.
- Prisma закреплена на 7.10.1. Тег `latest` указывает на релиз-кандидат 8.0, поэтому версию не поднимать. Скиллы `prisma-cli` и `prisma-client-api` описывают ту же линейку 7.x.

## Better Auth

Скиллы `better-auth-*` и `email-and-password-best-practices` установлены без правок и описывают последнюю версию библиотеки. Проект закреплён на 1.7.29, и при расхождении приоритет у документации этой версии и у ADR 00. Поправки к скиллам:

- `session.cookieCache` и `secondaryStorage` не включаются, даже если скилл советует их для производительности. С ними отозванная сессия остаётся валидной до истечения кэша.
- Модели Better Auth в `schema.prisma` правятся вручную. Вывод `auth generate` пишется во временный файл и только сверяется с ними: `--output prisma/schema.prisma` из скилла не используется. Команда `auth migrate` не используется, потому что миграции создаёт Prisma.
- CLI Better Auth запускается закреплённой версией: `pnpm dlx auth@1.7.29 generate --output <временный файл>`, а не `npx auth@latest`.
- Обязательные настройки (argon2id, `storeIdentifier: "hashed"`, UUID v7, лимиты и другие) перечислены в разделе «Аутентификация» ADR 00.

## Тесты

| Уровень  | Файл                           | Что проверяет                                                     |
| -------- | ------------------------------ | ----------------------------------------------------------------- |
| Домен    | `domain/*.spec.ts`             | Бизнес-правила агрегатов и value objects без моков                |
| Use case | `use-cases/*.use-case.spec.ts` | Сценарий use case'а на in-memory адаптерах портов                 |
| Адаптер  | `infrastructure/*.int-spec.ts` | Репозиторий на реальном PostgreSQL в Testcontainers               |
| HTTP     | `presentation/*.int-spec.ts`   | Маршрут через `createTestApp()` и supertest: статус, тело, ошибки |

**Документирующие тесты домена.** Тесты домена являются исполняемой документацией бизнес-правил, поэтому:

- `describe` называет понятие из глоссария, а имя теста формулирует правило законченным предложением на английском: `it('does not start a sprint while another sprint in the project is active')`.
- На каждый инвариант и каждый запрещённый переход есть отдельный тест.
- Данные готовятся фабриками (`aSprint({ ... })`) с осмысленными значениями по умолчанию, чтобы в тесте были видны только значимые для правила поля.
- Моков нет: домен тестируется напрямую.

**Use case'ы** тестируются на in-memory адаптерах из `testing/`, а не на `vi.fn()`-моках репозиториев. Fake хранит состояние, поэтому тест проверяет результат, а не последовательность вызовов. Моки допустимы только для внешних систем (почта, OAuth-провайдер).

**Integration-тесты** поднимают PostgreSQL в Testcontainers через `test/global-setup.ts`. Поправка к скиллу `tdd`: в integration-тестах адаптеров и HTTP разрешено проверять состояние PostgreSQL напрямую через Prisma, потому что сохранённые данные и есть наблюдаемое поведение репозитория.

## Скиллы

Скилл `nestjs-best-practices` является урезанным форком под этот стек. Если пример из скилла расходится с этим файлом (например, использует `vi.fn()`-мок репозитория вместо in-memory адаптера), правило этого файла важнее.
