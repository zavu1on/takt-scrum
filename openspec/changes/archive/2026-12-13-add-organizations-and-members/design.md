# Design

## Context

Мотивация описана в proposal.md, требования описаны в `specs/`. Здесь собрано только то, что определяет подход.

- В бэкенде есть один bounded context `src/modules/profile` и модули платформы `auth`, `mail`, `storage`, `prisma`, `common`. Контекст `profile` сам читает и пишет таблицу `users` через `PrismaUserProfileRepository`, а модуль `auth` отдаёт хелпер `isDeletedUser`, который тоже читает `users` через Prisma.
- `SessionGuard` подключён глобально и кладёт в запрос `authUser` и `authSession`. `AllExceptionsFilter` переводит доменные ошибки в HTTP по таблицам `DomainErrorMapping` с полями `error`, `statusCode` и `code`, а у `apiErrorSchema` есть только `statusCode`, `error`, `message` и необязательный `code`.
- Обработка изображений (`ImageProcessor`, `SharpImageProcessor`) живёт в `profile` и уже экспортируется из `ProfileModule`, но других потребителей у неё нет.
- Почта поддерживает три типа писем. `MAIL_TEXTS` принимает один строковый параметр `newEmail`. pg-boss запускает только адаптер `PgBossMailQueue`, а общего планировщика задач нет.
- В Prisma нет транзакционного порта: каждый репозиторий пишет через `PrismaService` сам.
- Фронтенд защищает маршруты loader'ами `requireUser`, `requireGuest` и `redirectFromRoot`, которые сейчас ведут на `/onboarding`. Кнопка GitHub передаёт `callbackURL` и `newUserCallbackURL` равными `/onboarding`.
- Адрес фронтенда задаётся переменной `BETTER_AUTH_URL` (по умолчанию `http://localhost:3000`), и ссылки в письмах уже строятся от неё.
- Решения, принятые с человеком до артефактов: одно изменение на всю организационную часть M1, передача владения (ORG-06) входит в него, US-03 проверяется на ресурсах M1, мастер из двух шагов, хоткей `O` отложен, организации без других участников удаляются вместе с аккаунтом, статус `declined`, язык письма-приглашения берётся у пригласившего, если у получателя нет аккаунта.

## Goals / Non-Goals

**Goals:**

- Проверка членства и роли становится переиспользуемым механизмом, который проекты, задачи и спринты следующих milestone подключают одной строкой на контроллере.
- Инварианты организации (ровно один Owner, права Admin, выход и удаление участников) живут в одном агрегате и проверяются документирующими unit-тестами без БД.
- Операции, которые меняют несколько записей (создание организации с Owner, принятие приглашения, передача владения, удаление аккаунта с выходом из организаций), выполняются атомарно.
- Каждый экран имеет описанные состояния загрузки, пустоты, ошибки и прав, чтобы исполнитель не придумывал UX сам.

**Non-Goals:**

- Общий планировщик фоновых задач и ежедневная задача истечения приглашений. Истечение вычисляется при чтении (D5), а планировщик появится в M4 вместе со снапшотами Пульса.
- Лимит частоты приглашений. Приглашать могут только Owner и Admin с подтверждённым email, и это ограничение записывается в риски.
- Подтверждение email через принятие приглашения. Принятие по ссылке не меняет `emailVerified`, пользователь подтверждает адрес обычным письмом.
- Редиректы со старого slug (PRD, бизнес-правило 4). Форма только предупреждает.
- Проекты, задачи и поиск. Сценарии US-03 о задачах и поиске переносятся в M2.

## Decisions

### D1. Bounded context `organizations`

Организации, членства и приглашения живут в одном контексте `apps/backend/src/modules/organizations/`. Принятие приглашения меняет приглашение и членство одной транзакцией, а правила MEM-10 и MEM-08 смотрят на оба понятия сразу, поэтому два контекста общались бы почти на каждом use case'е. Альтернатива с отдельным контекстом `invitations` отклонена по этой причине.

```
modules/organizations/
├── domain/
│   ├── organization.ts             # агрегат Organization с сущностями Membership
│   ├── membership.ts               # сущность: роль, статус, joinedAt, removedAt, lastVisitedAt
│   ├── organization-roles.ts       # enum OrganizationRoles { Owner, Admin, Member }, enum MembershipStatuses
│   ├── organization-name.ts        # value object: trim, 2–64 символа
│   ├── slug.ts                     # value object Slug: формат, suggestNext(taken)
│   ├── working-days.ts             # value object: непустое множество дней ISO 1–7, битовая маска
│   ├── organization-settings.ts    # value object: часовой пояс, рабочие дни, флаг проектов
│   ├── invitation.ts               # агрегат Invitation: статус на момент времени, accept, decline, revoke, reissue
│   ├── invitation-statuses.ts      # enum InvitationStatuses { Pending, Accepted, Declined, Revoked, Expired }
│   ├── invitee-emails.ts           # value object: 1–20 адресов, нижний регистр, без повторов
│   └── organizations.errors.ts     # доменные ошибки с кодами из контрактов
├── application/
│   ├── ports/
│   │   ├── organization.repository.ts      # findById, findByIdForUpdate, findBySlug, save, slugsLike
│   │   ├── invitation.repository.ts        # findById, findByTokenHash, findPendingByEmails, findIncoming, listByOrganization, save, saveAll
│   │   ├── membership-lookup.ts            # активное членство пользователя в организации для guard
│   │   ├── user-directory.ts               # пользователи по id и email: имя, email, аватар, язык, подтверждение
│   │   ├── invitation-tokens.ts            # выпуск токена, токен по nonce, хеш токена
│   │   ├── invitation-mailer.ts            # ставит письмо-приглашение в MailQueue
│   │   ├── unit-of-work.ts                 # реэкспорт платформенного порта (D4)
│   │   └── clock.ts
│   └── use-cases/
│       ├── create-organization, check-slug-availability, list-my-organizations, record-visit,
│       ├── get-organization, update-organization-settings, upload-organization-logo,
│       ├── remove-organization-logo, get-organization-logo, leave-organization, transfer-ownership,
│       ├── list-members, change-member-role, remove-member,
│       ├── invite-members, list-sent-invitations, resend-invitation, revoke-invitation,
│       ├── get-invitation-link, view-invitation-by-token, accept-invitation, decline-invitation,
│       ├── list-incoming-invitations,
│       └── find-blocking-ownerships, depart-all-organizations      # для удаления аккаунта (D9)
├── infrastructure/
│   ├── prisma-organization.repository.ts, prisma-invitation.repository.ts,
│   ├── prisma-membership-lookup.ts, organization.mapper.ts, invitation.mapper.ts,
│   ├── auth-user-directory.ts          # адаптер над хелпером из src/auth (D7)
│   ├── hmac-invitation-tokens.ts       # node:crypto (D6)
│   └── mail-queue-invitation-mailer.ts
├── presentation/
│   ├── organizations.controller.ts     # /api/organizations, настройки, логотип, выход, владение, визит
│   ├── organization-logos.controller.ts
│   ├── members.controller.ts
│   ├── organization-invitations.controller.ts   # приглашения внутри организации
│   ├── my-invitations.controller.ts             # /api/me/invitations
│   ├── invitation-tokens.controller.ts          # /api/invitations?token= и /api/invitations/:token/*
│   ├── organization-access.guard.ts             # D3
│   ├── organization-access.decorators.ts        # @OrganizationRoute(), @RequireRoles(), @CurrentMembership()
│   └── organizations-error.mapping.ts
├── testing/  in-memory-organization.repository.ts, in-memory-invitation.repository.ts,
│             in-memory-user-directory.ts, fake-invitation-tokens.ts, recording-invitation-mailer.ts,
│             immediate-unit-of-work.ts, fixed-clock.ts, organization.factory.ts (anOrganization)
└── organizations.module.ts            # импортирует AuthModule, MailModule, StorageModule; экспортирует guard, use case'ы D9
```

**Агрегат `Organization`** содержит название, slug, логотип, настройки, отметку удаления и все членства, включая `removed`. Методы с доменными именами защищают инварианты:

| Метод | Правило |
| --- | --- |
| `Organization.found(input, owner, now)` | создатель становится Owner, рабочие дни Пн–Пт, флаг проектов включён |
| `rename`, `changeSlug`, `changeSettings`, `replaceLogo`, `removeLogo` | только Owner и Admin (`actor: Membership`) |
| `changeRole(actor, target, role)` | роль только `admin` или `member`; Admin не трогает Owner; Owner не меняет себя (`OWNER_ROLE_LOCKED`) |
| `removeMember(actor, target, now)` | Admin не удаляет Owner; нельзя удалить себя (`CANNOT_REMOVE_SELF`) |
| `leave(member, now)` | Owner не выходит (`OWNER_CANNOT_LEAVE`) |
| `transferOwnership(actor, target)` | только Owner; цель активна, не сам Owner (`INVALID_TRANSFER_TARGET`); прежний Owner становится Admin |
| `admit(userId, role, now)` | новое членство или восстановление `removed` (MEM-08); активное членство не дублируется |
| `recordVisit(member, now)` | отметка `lastVisitedAt` |
| `departAccount(userId, now)` | при единственном активном участнике ставит `deletedAt` организации, иначе переводит членство в `removed`; бросает ошибку, если пользователь Owner при других участниках |
| `hasBlockingOwner(userId)` | Owner при других активных участниках |

Инвариант «ровно один активный Owner» проверяется после каждого метода внутренним `assertSingleOwner()`. Организация в M1 содержит десятки участников, поэтому загрузка всех членств вместе с агрегатом допустима, а список участников для экрана читается отдельным запросом (D7).

**Агрегат `Invitation`** хранит email, роль, статус, `tokenHash`, `tokenNonce`, `invitedBy`, `sentAt`, `expiresAt` и `respondedAt`. Метод `statusAt(now)` возвращает `Expired` для `Pending` с наступившим сроком. Методы `accept(email, now)`, `decline(email, now)`, `revoke(now)`, `reissue(token, now)` и `expire(now)` бросают `InvitationExpiredError`, `InvitationNotPendingError` или `InvitationEmailMismatchError`. Сравнение email идёт без учёта регистра.

### D2. HTTP API

Все маршруты ниже, кроме отмеченных, закрыты сессией. Маршруты с `:orgId` проходят guard из D3, а столбец «Роль» задаёт `@RequireRoles`.

| Маршрут | Роль | Тело или параметры | Ответ | Ошибки |
| --- | --- | --- | --- | --- |
| `GET /api/organizations` | — | — | `200`, `myOrganizationsResponseSchema` | — |
| `POST /api/organizations` | — | `createOrganizationRequestSchema` | `201`, `organizationResponseSchema` | `400 INVALID_SLUG`, `409 SLUG_TAKEN` |
| `GET /api/organizations/slug-availability` | — | `?slug=&organizationId=` | `200`, `slugAvailabilityResponseSchema` | `400 INVALID_SLUG` |
| `GET /api/organizations/:orgId` | любая | — | `200`, `organizationResponseSchema` | — |
| `PATCH /api/organizations/:orgId` | owner, admin | `updateOrganizationRequestSchema` | `200`, `organizationResponseSchema` | `400 INVALID_SLUG`, `409 SLUG_TAKEN` |
| `PUT /api/organizations/:orgId/logo` | owner, admin | `multipart/form-data`, поле `file` | `200`, `organizationResponseSchema` | `413 LOGO_TOO_LARGE`, `400 LOGO_INVALID_IMAGE` |
| `DELETE /api/organizations/:orgId/logo` | owner, admin | — | `200`, `organizationResponseSchema` | — |
| `GET /api/organization-logos/:logoId` | — | — | `200 image/webp` | `404` |
| `PUT /api/organizations/:orgId/visit` | любая | — | `204` | — |
| `POST /api/organizations/:orgId/leave` | любая | — | `204` | `409 OWNER_CANNOT_LEAVE` |
| `POST /api/organizations/:orgId/ownership-transfer` | owner | `transferOwnershipRequestSchema` (`membershipId`) | `200`, `organizationResponseSchema` | `400 INVALID_TRANSFER_TARGET` |
| `GET /api/organizations/:orgId/members` | любая | — | `200`, `membersResponseSchema` | — |
| `PATCH /api/organizations/:orgId/members/:membershipId` | owner, admin | `changeMemberRoleRequestSchema` | `200`, `memberResponseSchema` | `403 FORBIDDEN_ROLE`, `409 OWNER_ROLE_LOCKED`, `404` |
| `DELETE /api/organizations/:orgId/members/:membershipId` | owner, admin | — | `204` | `403 FORBIDDEN_ROLE`, `409 CANNOT_REMOVE_SELF`, `404` |
| `GET /api/organizations/:orgId/invitations` | owner, admin | — | `200`, `sentInvitationsResponseSchema` | — |
| `POST /api/organizations/:orgId/invitations` | owner, admin | `inviteMembersRequestSchema` | `201`, `sentInvitationsResponseSchema` | `403 EMAIL_NOT_VERIFIED`, `409 ALREADY_MEMBER`, `409 ALREADY_INVITED` |
| `POST /api/organizations/:orgId/invitations/:invitationId/resend` | owner, admin | — | `200`, `sentInvitationResponseSchema` | `409 INVITATION_NOT_PENDING`, `404` |
| `POST /api/organizations/:orgId/invitations/:invitationId/revoke` | owner, admin | — | `200`, `sentInvitationResponseSchema` | `409 INVITATION_NOT_PENDING`, `404` |
| `GET /api/organizations/:orgId/invitations/:invitationId/link` | owner, admin | — | `200`, `invitationLinkResponseSchema` | `409 INVITATION_NOT_PENDING`, `404` |
| `GET /api/me/invitations` | — | — | `200`, `incomingInvitationsResponseSchema` | — |
| `POST /api/me/invitations/:invitationId/accept` | — | — | `200`, `organizationResponseSchema` | `404 INVITATION_NOT_FOUND`, `410 INVITATION_EXPIRED`, `409 INVITATION_NOT_PENDING` |
| `POST /api/me/invitations/:invitationId/decline` | — | — | `204` | те же |
| `GET /api/invitations` | публичный | `?token=` (`invitationTokenQuerySchema`) | `200`, `invitationPreviewResponseSchema` | `400` без токена, `404 INVITATION_NOT_FOUND` |
| `POST /api/invitations/:token/accept` | — | — | `200`, `organizationResponseSchema` | `404`, `410 INVITATION_EXPIRED`, `409 INVITATION_NOT_PENDING`, `403 INVITATION_EMAIL_MISMATCH` |
| `POST /api/invitations/:token/decline` | — | — | `204` | те же |

- Маршрут `/api/organizations` использует `organizationId` в адресе, а не slug. Slug меняется в настройках, и адрес API не должен меняться вместе с ним. Фронтенд находит организацию по slug в своём списке организаций (D13).
- `GET /api/organizations/slug-availability` раскрывает, занят ли slug. Это неизбежно при глобальной уникальности, а slug и так виден в адресе организации.
- Входящее приглашение по идентификатору ищется только среди приглашений на подтверждённый email текущего пользователя. Чужое приглашение и приглашение для неподтверждённого адреса дают одинаковый `404 INVITATION_NOT_FOUND`.
- Логотип загружается тем же `FileInterceptor` с `memoryStorage()` и лимитом `ORG_LOGO_MAX_BYTES`, что и аватар, а отдаётся с теми же заголовками (`image/webp`, `nosniff`, `private, max-age=31536000, immutable`, `default-src 'none'`).
- Ошибки с перечнем (`ALREADY_MEMBER`, `ALREADY_INVITED`, `DELETION_SOLE_OWNER`) кладут его в новое поле `details` ответа (D10).

### D3. Guard членства и роли

`OrganizationAccessGuard` подключается декоратором `@OrganizationRoute()` на контроллере. Guard берёт `orgId` из параметров маршрута, проверяет формат UUID, вызывает порт `MembershipLookup.findActive(orgId, userId)` и кладёт результат (`organizationId`, `membershipId`, `role`) в запрос. Параметр-декоратор `@CurrentMembership()` достаёт его в контроллере.

- Не-UUID, неизвестная организация, удалённая организация, отсутствие членства и членство `removed` дают одну ошибку `OrganizationNotFoundError` → `404 ORGANIZATION_NOT_FOUND`. Ответы неотличимы, потому что проверка делается одним запросом `memberships JOIN organizations WHERE status = 'active' AND deleted_at IS NULL`.
- `@RequireRoles(Owner, Admin)` проверяется тем же guard'ом после членства и даёт `403 FORBIDDEN_ROLE`. Это грубая проверка по матрице 9.2, а тонкие правила (Admin не трогает Owner) проверяет агрегат.
- Use case получает `actorMembershipId` из guard'а и сам загружает организацию, поэтому вложенный ресурс (`membershipId`, `invitationId`) ищется только внутри `orgId` из адреса. Ресурс другой организации даёт `404` (требование «Ресурсы организации не смешиваются»).
- Guard и декораторы экспортируются из `OrganizationsModule`. Будущие контексты (проекты в M2) импортируют модуль и вешают `@OrganizationRoute()` на свои контроллеры.
- Альтернатива с глобальным guard'ом, который ищет `orgId` в любом маршруте, отклонена: маршрут без параметра молча остался бы без проверки, а явный декоратор виден в коде и проверяется тестом изоляции (Test seams).

### D4. Транзакции: платформенный порт `UnitOfWork`

В `src/prisma/` появляются порт `UnitOfWork` с методом `run<T>(work: () => Promise<T>): Promise<T>` и адаптер `PrismaUnitOfWork`. Адаптер открывает интерактивную транзакцию Prisma и кладёт её клиент в `AsyncLocalStorage`, а `PrismaService` получает геттер `db`, который возвращает клиент активной транзакции или обычный клиент. Репозитории `organizations` и `profile` переходят с `this.prisma.<model>` на `this.prisma.db.<model>`.

- Это первое место, где use case меняет несколько агрегатов, и `apps/backend/CLAUDE.md` прямо требует оформлять транзакцию портом. Неявная передача клиента через `AsyncLocalStorage` позволяет use case'у `profile` и use case'ам `organizations` работать в одной транзакции без передачи клиента параметрами (D9).
- Use case'ы, которые меняют организацию, загружают её через `findByIdForUpdate`. Он выполняет `SELECT id FROM organizations WHERE id = $1 FOR UPDATE` внутри транзакции перед загрузкой агрегата, поэтому две одновременные передачи владения или смены ролей выполняются по очереди, и инвариант «один Owner» не ломается гонкой.
- В unit-тестах порт заменяет `ImmediateUnitOfWork`, который просто вызывает `work()`.
- Альтернатива с пакетом `@nestjs-cls/transactional` отклонена: он добавляет зависимость и свой DI-слой ради одного геттера.

### D5. Истечение приглашений без планировщика

Статус приглашения вычисляется методом `Invitation.statusAt(now)` при каждом чтении и действии, поэтому наблюдаемое поведение не зависит от фоновой задачи. В базе запись может оставаться `pending` после срока. Чтобы она не мешала новому приглашению:

- частичный уникальный индекс `invitations (organization_id, email) WHERE status = 'pending'` не даёт создать два ожидающих приглашения одновременно;
- `InviteMembersUseCase` внутри транзакции находит ожидающие записи для адресов, переводит просроченные в `expired` методом `expire(now)` и сохраняет их до вставки новых;
- нарушение индекса при гонке двух запросов переводится в `ALREADY_INVITED`.

Prisma не описывает частичные индексы в схеме, поэтому миграция создаётся командой `db:migrate --create-only`, индекс дописывается в SQL этой новой миграции до её применения, а в `schema.prisma` ставится комментарий со ссылкой на миграцию. Ежедневная задача из бизнес-правила 8 добавится в M4 как первый потребитель общего планировщика.

### D6. Токен приглашения

Ссылку нужно копировать из интерфейса (MEM-11) в любой момент, а хранить токен в открытом виде нельзя. Поэтому токен не хранится, а вычисляется:

- `token = base64url(HMAC-SHA256(key, invitationId + "." + nonce))`, где `nonce` равен 16 случайным байтам и хранится в `invitations.token_nonce`;
- `key = HMAC-SHA256(BETTER_AUTH_SECRET, "takt:invitation-token:v1")`, поэтому новой переменной окружения не нужно;
- для поиска по токену хранится `token_hash = sha256(token)` с уникальным индексом;
- повторная отправка выдаёт новый `nonce`, поэтому старый токен перестаёт находиться.

Утечка одной базы не раскрывает действующие ссылки, потому что для вычисления токена нужен секрет приложения. Альтернативы отклонены: шифрование токена AES-GCM даёт ту же безопасность сложнее, а выпуск нового токена при каждом копировании ломает ссылку из уже отправленного письма.

### D7. Справочник пользователей и список участников

Контексту `organizations` нужны имя, email, аватар, язык и подтверждение email пользователей, а также поиск пользователя по email (MEM-10, язык письма). Модуль `auth` владеет таблицей `users` вместе с Better Auth и уже отдаёт хелпер `isDeletedUser`, поэтому рядом с ним появляется хелпер `createUserDirectory(prisma)` с методами `findByIds(ids)` и `findByEmail(email)`. Порт `UserDirectory` контекста `organizations` реализуется адаптером `AuthUserDirectory` над этим хелпером, и удалённые пользователи из справочника не возвращаются.

Список участников собирается use case'ом `ListMembersUseCase`: активные членства организации плюс один запрос `findByIds`. Отдельная read-модель с JOIN по `users` отклонена, потому что она читала бы таблицу другого модуля в обход справочника.

Альтернатива с зависимостью `organizations → profile` отклонена: `profile` сам зависит от `organizations` при удалении аккаунта (D9), и модули NestJS образовали бы цикл.

### D8. Логотип и обработка изображений в `src/storage`

Порт `ImageProcessor` и адаптер `SharpImageProcessor` переезжают из `profile` в модуль платформы `src/storage/`. Метод `normalizeAvatar(input)` становится `normalizeSquareImage(input, sizePx)`, а ошибка `InvalidImageError` переезжает в `storage/domain`. Профиль ловит её и бросает свою `InvalidAvatarImageError`, контекст организаций бросает `InvalidLogoImageError`, поэтому коды ошибок контекстов не меняются.

- Логотип хранится по ключу `organization-logos/<logoId>.webp`, а организация хранит `logo_id`. Адрес логотипа в ответе равен `/api/organization-logos/<logoId>`.
- Замена логотипа удаляет прежний файл после сохранения организации, как это делает аватар.
- Альтернатива с импортом `ImageProcessor` из `ProfileModule` отклонена из-за цикла модулей (D7), а копия адаптера в `organizations` отклонена как дублирование нативной зависимости.

### D9. Удаление аккаунта и организации

`DeleteAccountUseCase` контекста `profile` получает новый порт `OrganizationMemberships` с методами `findBlockingOwnerships(userId)` и `departAll(userId, now)`. Адаптер `OrganizationsMembershipsAdapter` в `profile/infrastructure` вызывает экспортированные use case'ы `FindBlockingOwnershipsUseCase` и `DepartAllOrganizationsUseCase` контекста `organizations`. `ProfileModule` импортирует `OrganizationsModule`, и обратной зависимости нет.

Порядок внутри use case'а:

1. Профиль загружается, и `profile.delete(proof, now)` проверяет подтверждение без сохранения.
2. `findBlockingOwnerships` возвращает организации, где пользователь является Owner при других активных участниках. Непустой список бросает `DeletionSoleOwnerError` с перечнем → `409 DELETION_SOLE_OWNER` и `details.organizations`.
3. `UnitOfWork.run` атомарно вызывает `departAll` (каждая организация вызывает `departAccount`) и сохраняет удалённый профиль вместе с завершением сессий.

Неверное подтверждение проверяется раньше владения, поэтому пользователь с неверным паролем получает ошибку пароля, а не список организаций. Это не раскрывает ничего нового, потому что пользователь и так видит свои организации.

### D10. Контракты

Новые области `packages/contracts/src/organizations/organizations.ts` и `packages/contracts/src/invitations/invitations.ts`:

```ts
ORGANIZATION_NAME_MIN = 2; ORGANIZATION_NAME_MAX = 64
SLUG_MIN = 3; SLUG_MAX = 40
slugSchema = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).min(SLUG_MIN).max(SLUG_MAX)
slugify(name: string): string            // правила из спеки «Slug из названия», таблица транслитерации кириллицы
ORGANIZATION_ROLES = ['owner', 'admin', 'member']; ASSIGNABLE_ROLES = ['admin', 'member']
weekdaySchema = z.number().int().min(1).max(7)                   // ISO: 1 = понедельник
workingDaysSchema = z.array(weekdaySchema).min(1).max(7).refine(unique)
createOrganizationRequestSchema = z.strictObject({ name, slug })
updateOrganizationRequestSchema = z.strictObject({ name?, slug?, timezone?, workingDays?, membersCanCreateProjects? }).refine(hasAtLeastOneField)
organizationResponseSchema = { id, name, slug, logoUrl, timezone, workingDays, membersCanCreateProjects, role }
myOrganizationsResponseSchema = z.array({ id, name, slug, logoUrl, role })
slugAvailabilityResponseSchema = { slug, available, suggestion: slugSchema.nullable() }
transferOwnershipRequestSchema = z.strictObject({ membershipId: z.uuid() })
memberResponseSchema = { membershipId, userId, name, email, avatarUrl, role, joinedAt }
changeMemberRoleRequestSchema = z.strictObject({ role: z.enum(ASSIGNABLE_ROLES) })
ORG_LOGO_MAX_BYTES = 5 MiB; ORG_LOGO_MIME_TYPES = AVATAR_MIME_TYPES
ORGANIZATION_ERROR_CODES = ['ORGANIZATION_NOT_FOUND', 'FORBIDDEN_ROLE', 'INVALID_SLUG', 'SLUG_TAKEN',
  'OWNER_CANNOT_LEAVE', 'OWNER_ROLE_LOCKED', 'CANNOT_REMOVE_SELF', 'INVALID_TRANSFER_TARGET',
  'LOGO_TOO_LARGE', 'LOGO_INVALID_IMAGE']

INVITATION_STATUSES = ['pending', 'accepted', 'declined', 'revoked', 'expired']
INVITE_MAX_EMAILS = 20; INVITATION_TTL_DAYS = 7
inviteMembersRequestSchema = z.strictObject({ emails: z.array(emailSchema).min(1).max(20), role: z.enum(ASSIGNABLE_ROLES) })
parseInviteeEmails(text: string): string[]          // разбор поля формы по запятым и переводам строк
sentInvitationResponseSchema = { id, email, role, status, invitedByName, sentAt, expiresAt }
invitationLinkResponseSchema = { url }
incomingInvitationResponseSchema = { id, organization: { name, slug, logoUrl }, role, invitedByName, expiresAt }
invitationTokenQuerySchema = z.object({ token: z.string().min(1).max(128) })
invitationPreviewResponseSchema = { organizationName, invitedByName, email, role, status, expiresAt, accountExists }
INVITATION_ERROR_CODES = ['EMAIL_NOT_VERIFIED', 'ALREADY_MEMBER', 'ALREADY_INVITED', 'INVITATION_NOT_FOUND',
  'INVITATION_EXPIRED', 'INVITATION_NOT_PENDING', 'INVITATION_EMAIL_MISMATCH']
alreadyInvitedDetailsSchema = z.object({ emails: z.array(emailSchema) })
```

Изменения существующих схем аддитивные: `apiErrorSchema` получает необязательное `details: z.unknown()`, а `PROFILE_ERROR_CODES` получает `DELETION_SOLE_OWNER` со схемой `deletionSoleOwnerDetailsSchema = { organizations: [{ name, slug }] }`. `DomainErrorMapping` в `common` получает необязательную функцию `details(error)`. Переименований и удалений нет, поэтому ни бэкенд, ни фронтенд не ломаются до своих задач. `slugify` лежит в контрактах, потому что одна и та же функция нужна форме мастера и тестам бэкенда, а контракты зависят только от `zod`, и чистая функция это правило не нарушает.

### D11. Письмо-приглашение

`MessageTypes` получает значение `invitation`, а `MailMessage` получает подкласс `InvitationMessage` с полями `inviterName`, `organizationName` и `url`. Функции `MAIL_TEXTS` переходят с параметра `newEmail` на объект `MailTextParams` с необязательными `newEmail`, `inviterName` и `organizationName`. Формат задач остаётся совместимым: задачи старых типов не содержат новых полей и разбираются как раньше.

Язык письма выбирает use case: язык получателя, если `UserDirectory.findByEmail` его нашёл, иначе язык пригласившего. Письма ставятся в очередь после фиксации транзакции. Если постановка не удалась, приглашение уже сохранено, ошибка пишется в журнал, а Admin может отправить письмо повторно или скопировать ссылку.

### D12. Последняя организация

`memberships.last_visited_at` заменяет `users.last_org_id` из модели данных PRD. Удалённое членство и удалённая организация сами выпадают из выбора, а таблица `users` остаётся в ведении `auth` и `profile`. Список `GET /api/organizations` сортируется по `last_visited_at DESC NULLS LAST`, затем по названию, поэтому фронтенду достаточно взять первую организацию. `GET /api/me` не меняется.

Фронтенд отправляет `PUT /api/organizations/:orgId/visit`, когда layout организации монтируется с новым `orgId`, и инвалидирует список организаций.

### D13. Фронтенд: маршруты и слои FSD

```
/                                   redirectFromRoot: первая организация списка или /onboarding
/login, /signup                     requireGuest → '/'; /signup?invite=<token> в режиме приглашения
/invite/:token                      без guard'а, GuestLayout для гостя и AppLayout для пользователя
/onboarding                         экран онбординга
/onboarding/new                     шаг «Организация»
/onboarding/new/:orgSlug/colleagues шаг «Коллеги»
/o/:orgSlug                         OrganizationLayout: сайдбар, отметка визита, «Организация не найдена»
/o/:orgSlug/settings                → general
/o/:orgSlug/settings/general | members | invitations
/me/*                               без изменений
```

| Слой | Слайс | Что внутри | Статус |
| --- | --- | --- | --- |
| app | — | `routes.tsx`, `route-guards.ts` (корень и гость ведут на `/`), `app-layout.tsx` (логотип ведёт на `/`, кнопка сайдбара), `organization-layout.tsx` (поиск организации по slug, визит, страница «не найдена») | правка, новый |
| pages | `onboarding` | экран онбординга | переделка |
| pages | `onboarding-new-organization`, `onboarding-colleagues` | шаги мастера | новые |
| pages | `org-home` | заголовок организации и подсказка пригласить коллег | новый |
| pages | `org-settings-general`, `org-settings-members`, `org-settings-invitations` | разделы настроек организации | новые |
| pages | `invite` | страница приглашения | новый |
| pages | `signup` | режим приглашения: email из приглашения, принятие после регистрации | правка |
| widgets | `org-sidebar` | переключатель организаций, навигация, Sheet на узком экране | новый |
| widgets | `organization-switcher` | меню организаций, бейдж и список входящих приглашений, «Создать организацию» | новый |
| widgets | `org-settings-shell` | заголовок «Настройки организации», навигация разделов | новый |
| widgets | `organization-general-settings` | форма настроек, логотип, зона выхода и передачи владения | новый |
| widgets | `members-table` | поиск, фильтр, таблица или карточки, действия | новый |
| widgets | `invitations-panel` | форма приглашения и таблица отправленных приглашений | новый |
| widgets | `incoming-invitations` | список входящих с принятием и отклонением (онбординг) | новый |
| widgets | `account-settings` | текст и ссылки для `DELETION_SOLE_OWNER` | правка |
| features | `create-organization` | форма названия и адреса, мутация | новый |
| features | `update-organization-settings` | форма настроек, предупреждение о смене slug, мутация | новый |
| features | `change-organization-logo` | загрузка без обрезки и удаление, мутации | новый |
| features | `leave-organization`, `transfer-ownership` | диалоги подтверждения и мутации | новые |
| features | `change-member-role`, `remove-member` | выбор роли, диалог удаления, мутации | новые |
| features | `invite-members` | поле адресов, выбор роли, разбор `parseInviteeEmails`, мутация; используется в мастере и в настройках | новый |
| features | `resend-invitation`, `revoke-invitation`, `copy-invitation-link` | действия строки приглашения | новые |
| features | `respond-to-invitation` | принять и отклонить по идентификатору или токену | новый |
| features | `record-organization-visit` | мутация визита | новый |
| features | `sign-in-with-github` | `callbackURL` и `newUserCallbackURL` принимают адрес, по умолчанию `/` | правка |
| features | `delete-account` | обработка `DELETION_SOLE_OWNER` | правка |
| entities | `organization` | `organizationsQuery`, `organizationQuery(id)`, `slugAvailabilityQuery`, queryKey-фабрика, `useCurrentOrganization()` (slug из `useParams` и список), `canManage(role)`, `OrganizationLogo`, `RoleBadge`, `SlugField` | новый |
| entities | `member` | `membersQuery(orgId)`, `filterMembers(members, search, role)` | новый |
| entities | `invitation` | `sentInvitationsQuery`, `incomingInvitationsQuery`, `invitationPreviewQuery(token)`, `InvitationStatusBadge` | новый |
| shared | `ui` | компоненты shadcn `table`, `badge`, `sheet`, `select`, `tabs` при отсутствии | правка |
| shared | `i18n` | ключи `organizations.*`, `members.*`, `invitations.*`, `onboarding.*` в RU и EN | правка |

- Текущая организация определяется хуком `useCurrentOrganization()` из `entities/organization`, а не React Context. Хук читает slug из адреса и находит организацию в кеше `organizationsQuery`, поэтому фичи получают `organizationId` без отдельного глобального состояния.
- `SlugField` лежит в `entities/organization/ui`, потому что его используют две фичи (`create-organization` и `update-organization-settings`). Поле запрашивает `slugAvailabilityQuery` с задержкой 300 мс после ввода и показывает состояния «Проверяем…», «Адрес свободен», «Адрес занят» с кнопкой-подсказкой и ошибку формата.
- Мутации инвалидируют ключи: создание, принятие, выход, передача владения и визит инвалидируют `organizations`; изменения участников инвалидируют `members(orgId)`; приглашения инвалидируют `sentInvitations(orgId)` и `incomingInvitations`.
- Ответ `403 FORBIDDEN_ROLE` на странице переводит её в состояние «Недостаточно прав», а `404 ORGANIZATION_NOT_FOUND` во время работы (например, участника удалили) инвалидирует список организаций и показывает «Организация не найдена».

### D14. UX: экраны и состояния

Отступы следуют сетке 4px, цвета берутся только из токенов, движение следует ADR 04. `▌` обозначает текущий пункт навигации, `[ … ]` кнопку, `(…)` поле.

#### Сайдбар и переключатель

```
1280px                                         <1024px
+--------------------+----------------------+   +------------------------------+
| [A] Acme      v (2)|  Шапка: логотип, меню|   | [=] Takt            (Анна)   |
|                    +----------------------+   +------------------------------+
| ▌ Главная          |  Содержимое          |   | Содержимое                   |
|   Настройки орг.   |                      |   |                              |
+--------------------+----------------------+   +------------------------------+
                                                [=] открывает Sheet слева с тем же сайдбаром
Меню переключателя:
+------------------------------+
| Организации                  |
|  [A] Acme              v     |
|  [B] Beta                    |
| Приглашения (2)              |
|  Gamma · Admin  [Принять] [x]|
| + Создать организацию        |
+------------------------------+
```

- Сайдбар шириной 240 px. Логотип организации 24 px, без логотипа показываются инициалы на цвете из `avatar-color` по `organizationId`.
- Бейдж показывает число входящих приглашений и скрыт при нуле. Принятие внутри меню показывает индикатор на кнопке и после успеха открывает организацию.

#### Онбординг `/onboarding`

Колонка шириной до 640 px по центру: заголовок «Добро пожаловать, {имя}!», карточка «Создать организацию» с текстом «Организация объединяет команду и её проекты» и кнопкой, затем блок «Приглашения». Блок приглашений имеет состояния: скелетон из двух строк, список карточек приглашений, «Приглашений пока нет. Попросите коллегу пригласить вас на {email}» и «Подтвердите email, чтобы увидеть приглашения». Если организации есть, сверху стоит блок «Ваши организации» со ссылками.

#### Мастер

Карточка шириной до 480 px, над ней индикатор «Шаг 1 из 2». Шаг «Организация» содержит поля «Название» и «Адрес» с префиксом `takt.app/o/` и кнопку «Создать». Шаг «Коллеги» содержит поле адресов (`Textarea`, подсказка «Через запятую или с новой строки, до 20 адресов»), выбор роли (по умолчанию Member) и кнопки «Пригласить» и «Пропустить». Кнопки блокируются на время запроса.

#### Настройки организации

Каркас повторяет `/me/*`: слева навигация «Основное», «Участники», «Приглашения» от 768 px, вкладки на меньшей ширине. Member не видит пункт «Приглашения».

- «Основное»: карточка логотипа (превью 64 px, «Загрузить», «Удалить»), форма с полями и панель несохранённых изменений `sticky-action-bar` как в профиле. Рабочие дни выбираются `ToggleGroup` с семью кнопками «Пн»…«Вс». Предупреждение о смене slug показывается `Alert` под полем, пока новое значение отличается от сохранённого. Ниже стоит «Опасная зона» с выходом или передачей владения.
- «Участники»: строка поиска и `Select` роли над таблицей. Колонки: участник (аватар, имя, «Вы»), email, роль (`Select` для управляемых строк, `RoleBadge` для остальных), дата вступления, меню действий. Скелетон показывает пять строк. На ширине меньше 768 px строки становятся карточками.
- «Приглашения»: форма из фичи `invite-members` и таблица с колонками email, роль, статус (`InvitationStatusBadge`: «Ожидает», «Истекло», «Отозвано», «Отклонено»), пригласил, срок, действия.

#### Страница приглашения `/invite/:token`

Карточка по центру: логотип Takt, «{Имя} приглашает вас в {Организация}», роль, email приглашения и кнопки по состоянию из спеки. Состояния загрузки, истечения и недействительности имеют собственный текст и ссылку на корневой адрес.

### D15. Документы

- PRD: раздел 18 (критерий готовности M1 без сценариев о задачах и поиске, их перенос в M2), модель данных (`memberships.last_visited_at` вместо `users.last_org_id`, статус `declined`), бизнес-правило 8 (ежедневная задача в M4), журнал версий.
- `apps/backend/CLAUDE.md`: контекст `organizations` в дереве, порт `UnitOfWork` и геттер `PrismaService.db`, `ImageProcessor` в `storage`, справочник пользователей в `auth`, правило «маршрут с данными организации помечается `@OrganizationRoute()`».
- `docs/nightly/README.md`: статус M1 после слияния.

## Risks / Trade-offs

- [Интерактивные транзакции Prisma держат соединение и по умолчанию прерываются через 5 секунд] → внутри `UnitOfWork.run` нет сетевых вызовов: письма ставятся в очередь и файлы пишутся в хранилище после фиксации.
- [`AsyncLocalStorage` скрывает, что репозиторий работает в транзакции] → геттер `db` документирован в `apps/backend/CLAUDE.md`, а integration-тест `PrismaUnitOfWork` проверяет откат обеих записей при ошибке.
- [Удаление логотипа или аватара из хранилища после фиксации может не выполниться] → остаётся лишний файл без ссылок, данные пользователя не страдают. Очистка сирот появится вместе с общим планировщиком.
- [Приглашения можно рассылать без лимита частоты] → приглашать могут только Owner и Admin с подтверждённым email, а за один запрос уходит не больше 20 писем. Лимит добавится вместе с общим лимитом чувствительных операций из ADR 00.
- [Пользователь, зарегистрированный с чужим адресом, может принять приглашение по ссылке, если получит её] → ссылка приходит только на этот адрес, и владелец адреса уже не сможет зарегистрироваться. Входящие без ссылки показываются только при подтверждённом email.
- [Токен приглашения попадает в журнал HTTP-запросов] → `pino-http` пишет `req.url` вместе с query-параметрами, поэтому токен из `?token=` и токены в путях `POST /api/invitations/:token/*` видны в логах. Логи доступны только оператору, а маскирование токенов в журнале остаётся отдельным решением.
- [Slug удалённой организации занят навсегда] → восстановление и окончательное удаление появятся с ORG-07.
- [Перенос `ImageProcessor` трогает рабочий код профиля] → у переноса нет нового поведения, а существующие тесты аватара проверяют его без правок сценариев.
- [Загрузка всех членств вместе с агрегатом станет дорогой для больших организаций] → MVP рассчитан на команды до нескольких десятков человек. При росте членства выносятся в отдельный агрегат с блокировкой по организации.

## Migration Plan

1. Миграция Prisma создаёт таблицы `organizations`, `memberships` и `invitations`, перечисления ролей и статусов и частичный индекс из D5. Существующие данные не меняются, у всех пользователей нет организаций, и после входа они попадают на онбординг.
2. Новых переменных окружения и сервисов нет.
3. Задачи писем, поставленные до изменения, разбираются без изменений (D11).
4. Откат: удаление контекста и таблиц не затрагивает пользователей, профили и аватары. Маршруты фронтенда возвращаются к `/onboarding`.

## Test seams

Уровни: «контракты» (тест схемы или функции в `@takt/contracts`), «domain unit» (агрегат или value object без моков), «use case unit» (use case на fake-адаптерах из `testing/`), «backend integration» (supertest через `createTestApp()` или адаптер на PostgreSQL в Testcontainers), «frontend component» (Testing Library и MSW), «e2e» (Playwright с Mailpit).

| Требование | Сценарии | Workspace | Публичный интерфейс | Уровень |
| --- | --- | --- | --- | --- |
| organizations: Создание организации | Недопустимое название, Пробелы по краям названия | contracts | `createOrganizationRequestSchema.safeParse` | контракты |
| organizations: Создание организации | Успешное создание, Недопустимое название | backend | `Organization.found`, `OrganizationName` | domain unit |
| organizations: Создание организации | все сценарии | backend | `POST /api/organizations`, `GET /api/organizations` | backend integration |
| organizations: Формат slug | все сценарии | contracts | `slugSchema.safeParse` | контракты |
| organizations: Формат slug | Недопустимый slug | backend | `POST /api/organizations` | backend integration |
| organizations: Уникальность slug | Slug занят, Одновременное создание | backend | `POST /api/organizations` (два параллельных запроса) | backend integration |
| organizations: Slug из названия | все сценарии | contracts | `slugify` | контракты |
| organizations: Проверка доступности slug | Занятый slug с подсказкой | backend | `Slug.suggestNext(taken)` | domain unit |
| organizations: Проверка доступности slug | все сценарии | backend | `GET /api/organizations/slug-availability` | backend integration |
| organizations: Список организаций пользователя | все сценарии | backend | `GET /api/organizations` после `PUT .../visit` и удаления участника | backend integration |
| organizations: Отметка открытия организации | Отметка меняет порядок | backend | `Organization.recordVisit`; `PUT /api/organizations/:orgId/visit` | domain unit, backend integration |
| organizations: Настройки организации | Admin меняет настройки, Пустые рабочие дни | backend | `Organization.changeSettings`, `WorkingDays`, `OrganizationSettings` | domain unit |
| organizations: Настройки организации | все сценарии | backend | `GET` и `PATCH /api/organizations/:orgId` | backend integration |
| organizations: Логотип организации | Загрузка логотипа, Удаление логотипа | backend | `UploadOrganizationLogoUseCase`, `RemoveOrganizationLogoUseCase` на `InMemoryObjectStorage` и fake `ImageProcessor` | use case unit |
| organizations: Логотип организации | все сценарии | backend | `PUT` и `DELETE /api/organizations/:orgId/logo`, `GET /api/organization-logos/:logoId` | backend integration |
| organizations: Выход из организации | все сценарии | backend | `Organization.leave` | domain unit |
| organizations: Выход из организации | Member выходит | backend | `POST /api/organizations/:orgId/leave`, затем `GET /api/organizations/:orgId` | backend integration |
| organizations: Передача владения | все сценарии | backend | `Organization.transferOwnership`, `leave` | domain unit |
| organizations: Передача владения | Успешная передача, Admin не передаёт владение | backend | `POST /api/organizations/:orgId/ownership-transfer`, состояние `memberships` через Prisma | backend integration |
| organizations: Каркас страниц организации | все сценарии | frontend | `OrganizationLayout` на `/o/:orgSlug` с MSW `GET /api/organizations` | frontend component |
| organizations: Переключатель организаций | все сценарии | frontend | `OrganizationSwitcher` из `@/widgets/organization-switcher` | frontend component |
| organizations: Раздел «Основное» в настройках организации | все сценарии | frontend | страница `/o/:orgSlug/settings/general` с MSW | frontend component |
| organizations: Выход и передача владения в интерфейсе | все сценарии | frontend | страница `/o/:orgSlug/settings/general`, диалоги `leave-organization` и `transfer-ownership` | frontend component |
| organizations: Выход и передача владения в интерфейсе | Owner передаёт владение | e2e | передача владения и выход Анны в двух контекстах браузера | e2e |
| organization-members: Список участников | все сценарии | backend | `ListMembersUseCase` на `InMemoryUserDirectory` | use case unit |
| organization-members: Список участников | все сценарии | backend | `GET /api/organizations/:orgId/members` | backend integration |
| organization-members: Смена роли участника | все сценарии | backend | `Organization.changeRole` | domain unit |
| organization-members: Смена роли участника | Admin повышает Member, Admin не трогает Owner, Member не меняет роли | backend | `PATCH /api/organizations/:orgId/members/:membershipId` | backend integration |
| organization-members: Удаление участника | все сценарии | backend | `Organization.removeMember` | domain unit |
| organization-members: Удаление участника | Owner удаляет участника, Member не удаляет участников | backend | `DELETE /api/organizations/:orgId/members/:membershipId` | backend integration |
| organization-members: Раздел «Участники» в настройках организации | Поиск участника, Фильтр по роли | frontend | `filterMembers` из `@/entities/member` | frontend component |
| organization-members: Раздел «Участники» в настройках организации | все сценарии | frontend | страница `/o/:orgSlug/settings/members` с MSW | frontend component |
| invitations: Отправка приглашений | Недопустимые данные | contracts | `inviteMembersRequestSchema.safeParse`, `parseInviteeEmails` | контракты |
| invitations: Отправка приглашений | Несколько адресов | backend | `InviteeEmails` | domain unit |
| invitations: Отправка приглашений | все сценарии | backend | `InviteMembersUseCase` на in-memory репозиториях, `RecordingInvitationMailer`, `FakeInvitationTokens` | use case unit |
| invitations: Отправка приглашений | все сценарии | backend | `POST /api/organizations/:orgId/invitations` с `RecordingMailQueue` | backend integration |
| invitations: Запрет повторного приглашения | все сценарии | backend | `InviteMembersUseCase` | use case unit |
| invitations: Запрет повторного приглашения | Адрес уже участник, Ожидающее приглашение, Истёкшее приглашение не мешает | backend | `POST /api/organizations/:orgId/invitations`, сдвиг `expires_at` через Prisma | backend integration |
| invitations: Токен приглашения | все сценарии | backend | `HmacInvitationTokens.issue`, `tokenFor`, `hash` | domain unit (адаптер без внешних систем) |
| invitations: Токен приглашения | все сценарии | backend | `POST .../resend`, затем `GET /api/invitations?token=` со старым и новым токеном, содержимое `invitations` через Prisma | backend integration |
| invitations: Срок действия приглашения | все сценарии | backend | `Invitation.statusAt`, `accept` с `now` после срока | domain unit |
| invitations: Срок действия приглашения | Принятие истёкшего приглашения | backend | `POST /api/invitations/:token/accept` после сдвига `expires_at` | backend integration |
| invitations: Список отправленных приглашений | все сценарии | backend | `GET /api/organizations/:orgId/invitations` | backend integration |
| invitations: Повторная отправка приглашения | все сценарии | backend | `Invitation.reissue` | domain unit |
| invitations: Повторная отправка приглашения | Повторная отправка истёкшего | backend | `POST .../invitations/:invitationId/resend` с `RecordingMailQueue` | backend integration |
| invitations: Отзыв приглашения | Отзыв | backend | `Invitation.revoke`; `POST .../revoke`, затем `GET /api/me/invitations` | domain unit, backend integration |
| invitations: Ссылка приглашения | Ссылка совпадает с письмом | backend | `GET .../invitations/:invitationId/link` и ссылка из `RecordingMailQueue` | backend integration |
| invitations: Просмотр приглашения по ссылке | все сценарии | backend | `GET /api/invitations?token=` без cookie | backend integration |
| invitations: Принятие приглашения по ссылке | все сценарии | backend | `Invitation.accept`, `Organization.admit` | domain unit |
| invitations: Принятие приглашения по ссылке | все сценарии | backend | `AcceptInvitationUseCase` на in-memory репозиториях | use case unit |
| invitations: Принятие приглашения по ссылке | все сценарии | backend | `POST /api/invitations/:token/accept` | backend integration |
| invitations: Восстановление удалённого участника | Повторное вступление | backend | `Organization.admit` для членства `removed` | domain unit |
| invitations: Восстановление удалённого участника | Повторное вступление | backend | `POST /api/invitations/:token/accept`, число строк `memberships` через Prisma | backend integration |
| invitations: Отклонение приглашения | Отклонение по ссылке | backend | `Invitation.decline`; `POST /api/invitations/:token/decline` | domain unit, backend integration |
| invitations: Входящие приглашения | все сценарии | backend | `GET /api/me/invitations`, `POST /api/me/invitations/:invitationId/accept` | backend integration |
| invitations: Раздел «Приглашения» в настройках организации | все сценарии | frontend | страница `/o/:orgSlug/settings/invitations` с MSW и подменой `navigator.clipboard` | frontend component |
| invitations: Страница приглашения | все сценарии | frontend | страница `/invite/:token` для гостя и пользователя с MSW | frontend component |
| invitations: Страница приглашения | Чужой аккаунт | e2e | Глеб открывает ссылку Веры, «Выйти и сменить аккаунт», вход Веры, принятие | e2e |
| invitations: Регистрация по приглашению | Новый пользователь вступает сразу | frontend | страница `/signup?invite=<token>` с MSW | frontend component |
| invitations: Регистрация по приглашению | Новый пользователь вступает сразу | e2e | US-02: приглашение, ссылка из Mailpit, регистрация, `/o/acme` | e2e |
| invitations: Входящие приглашения в интерфейсе | все сценарии | frontend | `OrganizationSwitcher` с MSW `GET /api/me/invitations` | frontend component |
| invitations: Входящие приглашения в интерфейсе | Бейдж и принятие | e2e | US-02: существующий пользователь принимает из переключателя | e2e |
| tenant-isolation: Проверка членства | все сценарии | backend | таблица всех маршрутов с `:orgId` из D2, каждый с чужим, случайным и не-UUID `orgId` | backend integration |
| tenant-isolation: Проверка членства | Чужая организация | backend | `OrganizationAccessGuard` на `InMemoryMembershipLookup` | use case unit |
| tenant-isolation: Проверка членства | Чужая организация | e2e | US-03: пользователь двух организаций, запрос настроек третьей через `request` Playwright, `404` | e2e |
| tenant-isolation: Проверка роли в организации | Member и действие Admin | backend | таблица маршрутов с `@RequireRoles` из D2 от Member | backend integration |
| tenant-isolation: Ресурсы организации не смешиваются | все сценарии | backend | `DELETE .../members/:membershipId` и `POST .../invitations/:invitationId/revoke` с идентификатором другой организации | backend integration |
| onboarding: Экран онбординга | все сценарии | frontend | страница `/onboarding` с MSW | frontend component |
| onboarding: Шаг «Организация» мастера | все сценарии | frontend | страница `/onboarding/new` с MSW и фейковыми таймерами для задержки проверки | frontend component |
| onboarding: Шаг «Коллеги» мастера | все сценарии | frontend | страница `/onboarding/new/:orgSlug/colleagues` с MSW | frontend component |
| onboarding: Шаг «Организация» мастера | Создание организации | e2e | US-01: регистрация, онбординг, slug `acme` или `acme-2`, мастер, пропуск, `/o/<slug>` | e2e |
| access-control: API закрыт сессией по умолчанию | Публичный просмотр приглашения, Остальные маршруты приглашений закрыты | backend | `GET /api/invitations?token=` и `POST /api/invitations/:token/accept` без cookie | backend integration |
| access-control: Доступ к страницам по сессии | все сценарии | frontend | `redirectFromRoot`, `requireGuest`, `requireUser` через роутер с MSW | frontend component |
| access-control: Доступ к страницам по сессии | Вход открывает последнюю организацию | e2e | вход Анны после посещения «Beta» | e2e |
| authentication: Регистрация через GitHub | Успешная регистрация, Регистрация со страницы приглашения | frontend | `SignInWithGithubButton` с `callbackURL` | frontend component |
| authentication: Регистрация через GitHub | Успешная регистрация | backend | OAuth-поток из `test/github-oauth.ts` с `callbackURL: '/'` | backend integration |
| authentication: Вход через GitHub | Вход привязанным аккаунтом | frontend | `SignInWithGithubButton` на странице входа | frontend component |
| account-deletion: Единственный Owner не удаляет аккаунт | все сценарии | backend | `Organization.hasBlockingOwner`; `DeleteAccountUseCase` на in-memory адаптере `OrganizationMemberships` | domain unit, use case unit |
| account-deletion: Единственный Owner не удаляет аккаунт | все сценарии | backend | `DELETE /api/me`, состояние `users`, `sessions`, `memberships` через Prisma | backend integration |
| account-deletion: Организации и членства при удалении аккаунта | все сценарии | backend | `Organization.departAccount` | domain unit |
| account-deletion: Организации и членства при удалении аккаунта | все сценарии | backend | `DELETE /api/me`, затем `GET .../members` и `POST /api/invitations/:token/accept` | backend integration |
| account-deletion: Организации и членства при удалении аккаунта | все сценарии | backend | `PrismaUnitOfWork.run` откатывает обе записи при ошибке | backend integration |
| account-deletion: Отказ в удалении для Owner в интерфейсе | Список организаций в диалоге | frontend | страница `/me/account` с MSW `409 DELETION_SOLE_OWNER` | frontend component |
| mail-delivery: Состав писем | Письмо-приглашение, Письмо на английском, Задача без языка, Некорректная задача не отправляется | backend | `InvitationMessage.render`, `MailMessage.fromPayload` | domain unit |
| mail-delivery: Состав писем | Язык приглашения для нового адреса | backend | `InviteMembersUseCase` с `InMemoryUserDirectory` | use case unit |
| mail-delivery: Состав писем | Письмо-приглашение | e2e | письмо в Mailpit в сценарии US-02 | e2e |
| ui-foundation: Каркас страниц вошедшего пользователя | все сценарии | frontend | `AppLayout` с `AppHeader` | frontend component |
| ui-foundation: Сайдбар организации | все сценарии | frontend | `OrganizationLayout` с `OrgSidebar`, ширина через `matchMedia` | frontend component |
| ui-foundation: Адаптивность | все сценарии | e2e | `responsive.spec.ts` расширяется новыми страницами на 390, 768 и 1280 px | e2e |
