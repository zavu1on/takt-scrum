# Design

## Context

Мотивация описана в `proposal.md`, поведение описано в `specs/`. Обязательные настройки Better Auth зафиксированы в ADR 00, раздел «Аутентификация», и здесь не повторяются. Из ADR 00 на этот дизайн влияют три правила: `disableImplicitSignUp: true` у OAuth-провайдера, лимит AUTH-09 собственным счётчиком для `/sign-in/email` и `/request-password-reset` и обязательный integration-тест OAuth при `storeIdentifier: "hashed"`.

Текущее состояние, которое влияет на подход:

- `create-auth.ts` создаёт Better Auth с `requireEmailVerification: false`, без `emailVerification`, `sendResetPassword` и `socialProviders`. У всех существующих пользователей `emailVerified = false`.
- Модуль `src/auth/` не делится на слои DDD (исключение из `apps/backend/CLAUDE.md`). Почты и очередей на бэкенде ещё нет.
- `test/create-test-app.ts` умеет подменять только `nodeEnv`. Mailpit уже есть в `docker-compose.development.yaml` и поднимается в CI командой `pnpm infra:up`.
- `msw` есть в `catalog`, но используется только фронтендом.
- Поведение Better Auth 1.7.29 проверено по исходникам пакета. Ниже факты, на которые опирается дизайн:
  - неявное связывание при OAuth-входе (`handleOAuthUserInfo`) требует, чтобы провайдер был в `trustedProviders` или подтвердил email, и чтобы был подтверждён локальный email. За второе отвечает недокументированная опция `account.accountLinking.requireLocalEmailVerified`, по умолчанию `true`. При отказе браузер уходит на `errorCallbackURL?error=account_not_linked`;
  - явная привязка (`linkOAuthAccount`) требует живую сессию, подтверждённый провайдером email и совпадение email, если не включён `allowDifferentEmails`. Ошибки: `unable_to_link_account`, `email_doesn't_match`, `account_already_linked_to_different_user`;
  - провайдер GitHub запрашивает `read:user` и `user:email`, берёт email из `/user` или основной из `/user/emails`, а `emailVerified` берёт из флага `verified` этого адреса в `/user/emails`. Без email колбэк отдаёт `email_not_found`;
  - при `disableImplicitSignUp` вход без `requestSignUp: true` не создаёт пользователя и отдаёт `signup_disabled`;
  - `user.validateUserInfo` вызывается перед созданием пользователя с `source.action === "create-user"` и `source.method === "oauth"`. Ответ `{ error }` превращается в редирект на `errorCallbackURL?error=<код>`;
  - `signIn.social` принимает `callbackURL`, `errorCallbackURL`, `newUserCallbackURL`, `requestSignUp` и `additionalData`. `additionalData` попадает в OAuth state, и на колбэке его можно прочитать через `getOAuthState()` из `better-auth/api`;
  - `resetPassword` создаёт credential-аккаунт, если его нет, поэтому восстановление пароля задаёт пароль пользователю из GitHub. `setPassword` доступен только на сервере и здесь не нужен;
  - `changeEmail` при подтверждённом email и `sendChangeEmailConfirmation` сначала пишет на старый адрес. При занятом новом адресе он отвечает успехом и ничего не отправляет. Без `updateEmailWithoutVerification` неподтверждённый email меняется только по ссылке на новый адрес;
  - `sendVerificationEmail` с сессией отклоняет подтверждённый email кодом `EMAIL_ALREADY_VERIFIED`;
  - токены OAuth шифруются только при `account.encryptOAuthTokens: true`.

## Goals / Non-Goals

**Goals:**

- Сделать почтовый модуль, который потребители видят только через порт `MailQueue`. Замена pg-boss на BullMQ и Redis или вынос модуля в отдельный сервис не должны затрагивать модуль `auth`.
- Проверять OAuth-потоки integration-тестами полностью, от `sign-in/social` до колбэка, без доступа к настоящему GitHub.
- Закрыть все письма модуля аутентификации одним механизмом, который потом используют приглашения (MEM-02).

**Non-Goals:**

- Отвязка способов входа, `setPassword`, удаление аккаунта и проверка паролей по HIBP.
- Ограничение «без подтверждения email нельзя приглашать». Оно появится в изменении про приглашения, а признак `emailVerified` уже есть в `GET /api/me`.
- Продовый SMTP с TLS-сертификатами и шаблонизатор писем. Окружение локальное (PRD 1.1), а трёх писем мало для шаблонизатора.
- Глобальная обработка ошибок OAuth на фронтенде вне страниц входа, регистрации и онбординга.

## Decisions

### D1. Модуль платформы `src/mail/` со слоями внутри

Почта является общим сервисом для всех контекстов, а не предметной областью Takt, поэтому модуль лежит на уровне платформы, рядом с `prisma` и `auth`. В отличие от остальных модулей платформы, он делится внутри на слои `domain`, `application`, `infrastructure` и `testing`. Слои разделяют шаблоны писем, порты и адаптеры, а порты дают ту подменяемость, ради которой модуль выделяется. Это второе исключение из правила «модули платформы без слоёв», и оно записывается в `apps/backend/CLAUDE.md`.

```
src/mail/
+-- domain/
|   +-- mail-message.ts             # MessageTypes enum, abstract MailMessage with fromPayload()/toPayload()/render(),
|   |                               # VerifyEmailMessage, ResetPasswordMessage, ConfirmEmailChangeMessage, RenderedMail
|   +-- mail-message.spec.ts        # documenting tests of validation, texts, links, expiry, HTML escaping
+-- application/
|   +-- ports/
|   |   +-- mail-queue.ts           # abstract class MailQueue { enqueue(message) }
|   |   +-- mail-transport.ts       # abstract class MailTransport { send(rendered) }
|   +-- use-cases/
|       +-- deliver-mail.use-case.ts       # message.render() + transport.send
|       +-- deliver-mail.use-case.spec.ts
+-- infrastructure/
|   +-- pg-boss-mail-queue.ts       # MailQueue adapter, also runs the worker
|   +-- pg-boss-mail-queue.int-spec.ts
|   +-- nodemailer-mail-transport.ts
+-- testing/
|   +-- recording-mail-queue.ts     # fake MailQueue: keeps messages in memory
|   +-- in-memory-mail-transport.ts # fake MailTransport: keeps sent mails, can fail N times
+-- mail.module.ts                  # binds ports, exports MailQueue
```

Доменные сущности и value objects являются классами с методами (правило `apps/backend/CLAUDE.md`). Абстрактный класс `MailMessage` хранит тип письма из `enum MessageTypes`, адрес и ссылку `url` и объявляет абстрактный метод `render(): RenderedMail`. Производные классы `VerifyEmailMessage`, `ResetPasswordMessage` и `ConfirmEmailChangeMessage` (с полем `newEmail`) проверяют свои данные в конструкторе и строят тему, текст и HTML-версию письма. `render()` экранирует подставляемые значения в HTML-версии. `RenderedMail` является неизменяемым value object. Статический метод `MailMessage.fromPayload(payload)` проверяет payload задачи и восстанавливает нужный производный класс, а `toPayload()` превращает письмо в простой объект для очереди. Эта пара методов задаёт публичный формат сообщения модуля. Если модуль станет отдельным сервисом, формат будет описан схемой в `@takt/contracts`, а потребители не изменятся.

JSDoc порта `MailQueue` обязательно говорит, что текущий адаптер работает на pg-boss, а при необходимости, например если в проекте появится Redis как кэш, адаптер заменяется на связку BullMQ и Redis без изменения потребителей. Так попросил автор проекта.

Альтернативы:

- Bounded context `src/modules/mail/`. Его отклонили, потому что предметной области Takt у почты нет, а `src/modules/` остаётся только для контекстов из глоссария PRD.
- Плоский модуль `src/mail/` без слоёв, как остальные модули платформы. Его отклонили, потому что у почты есть собственная логика (типы писем, тексты, повторы), а порты в слое `application` отделяют потребителей от pg-boss и SMTP.

### D2. Очередь на pg-boss

`PgBossMailQueue` создаёт экземпляр pg-boss на `DATABASE_URL`, запускает его в `onApplicationBootstrap` и останавливает в `onApplicationShutdown`. Метод `enqueue` отправляет задачу в очередь `mail`, а обработчик очереди восстанавливает письмо через `MailMessage.fromPayload` и вызывает `DeliverMailUseCase`. Некорректный payload записывается в журнал и не повторяется. Worker живёт внутри адаптера, поэтому подмена `MailQueue` в тестах убирает pg-boss целиком.

Параметры очереди задаются объектом `MailQueueOptions` с DI-токеном, чтобы integration-тест мог сократить задержки:

| Параметр | Значение | Требование |
| --- | --- | --- |
| попытки | 5 (первая и 4 повтора) | mail-delivery: «Повтор доставки при сбое» |
| задержка повтора | 30 секунд с экспоненциальным ростом | там же |
| выполненные задачи | удаляются сразу | mail-delivery: «Хранение писем в очереди» |
| упавшие задачи | хранятся 7 дней | там же |

pg-boss создаёт свою схему `pgboss` при первом запуске, Prisma её не видит, и миграция Prisma не нужна. Версия pg-boss закрепляется точно, а имена опций сверяются с README установленной версии. В журнал пишутся тип письма и идентификатор задачи, но не адрес и не ссылка.

Альтернативы: BullMQ и Redis, RabbitMQ и своя таблица с `FOR UPDATE SKIP LOCKED`. Их отклонили по причинам из ADR 03: Redis противоречит PRD Q12 и ADR 00, RabbitMQ избыточен для монолита, а своя таблица требует писать повторы и очистку вручную.

### D3. SMTP-транспорт

`NodemailerMailTransport` отправляет письмо через nodemailer по настройкам из `AppConfig`. Новые переменные окружения:

| Переменная | По умолчанию | Примечание |
| --- | --- | --- |
| `SMTP_HOST` | `localhost` | Mailpit |
| `SMTP_PORT` | `1025` | Mailpit |
| `SMTP_SECURE` | `false` | TLS при подключении |
| `SMTP_USER`, `SMTP_PASS` | не заданы | задаются оба или ни одного |
| `MAIL_FROM` | `Takt <no-reply@takt.local>` | отправитель |

Значения по умолчанию указывают на Mailpit, поэтому разработчику и CI ничего задавать не нужно.

### D4. Better Auth ставит письма в очередь

`AuthModule` импортирует `MailModule`, а `createAuth(deps)` получает `mailQueue: MailQueue`. Колбэки Better Auth ждут `enqueue`, а не используют `runInBackground`, потому что постановка в очередь является короткой вставкой в БД, и её ошибка должна стать ошибкой запроса.

| Колбэк | Письмо | Ссылка |
| --- | --- | --- |
| `emailVerification.sendVerificationEmail` | `verify-email` | `url` от Better Auth (`/api/auth/verify-email?token=…&callbackURL=…`) |
| `emailAndPassword.sendResetPassword` | `reset-password` | собственная `${BETTER_AUTH_URL}/reset/${token}`, потому что PRD задаёт маршрут `/reset/:token`, а ссылка Better Auth ведёт через редирект на `?token=` |
| `user.changeEmail.sendChangeEmailConfirmation` | `confirm-email-change` на старый адрес | `url` от Better Auth |

Письмо на новый адрес при смене email Better Auth отправляет тем же `sendVerificationEmail`, поэтому это письмо типа `verify-email`.

### D5. Конфигурация Better Auth сверх ADR 00 и прошлого изменения

| Настройка | Значение | Зачем |
| --- | --- | --- |
| `emailVerification.sendOnSignUp` | `true` | email-verification: «Письмо подтверждения после регистрации по паролю» |
| `emailVerification.expiresIn` | 86 400 секунд | Ссылка действует 24 часа |
| `emailVerification.autoSignInAfterVerification` | `false` | Переход по ссылке не выполняет вход |
| `emailAndPassword.requireEmailVerification` | `false` (без изменений) | AUTH-03: без подтверждения можно работать |
| `emailAndPassword.resetPasswordTokenExpiresIn` | 3 600 секунд явно | AUTH-04 |
| `user.changeEmail.enabled` | `true` | AUTH-07 |
| `user.changeEmail.updateEmailWithoutVerification` | не задаётся (`false`) | Email меняется только по ссылке |
| `socialProviders.github` | только при заданных ключах | D7 |
| `socialProviders.github.disableImplicitSignUp` | `true` | ADR 00 |
| `account.accountLinking.enabled` | `true` | |
| `account.accountLinking.requireLocalEmailVerified` | `true` явно | Защита от захвата аккаунта через чужой неподтверждённый email. Опция недокументирована, поэтому записывается явно и покрывается тестом |
| `account.accountLinking.allowDifferentEmails` | `true` | Явная привязка GitHub с другим email. На неявное связывание не влияет |
| `account.accountLinking.trustedProviders` | не задаётся | ADR 00 |
| `account.encryptOAuthTokens` | `true` | authentication: «Хранение токенов GitHub» |
| `user.validateUserInfo` | отказ с кодом `email_not_verified`, если `source.method === "oauth"`, `source.action === "create-user"` и email не подтверждён | Регистрация через GitHub требует подтверждённого email. Встроенная `requireEmailVerification` провайдера сначала создаёт пользователя и только потом отказывает |
| `rateLimit.customRules` | `/request-password-reset`, `/send-verification-email`, `/change-email`, `/sign-in/social` и `/link-social` с тем же правилом, что у входа | Встроенное правило по умолчанию (для этих путей это 3 запроса за 10 секунд) срабатывает в тестах. Реальный лимит восстановления задаёт D6 |
| `databaseHooks.user.update.before` | ставит `emailVerified: true`, если обновление меняет `email` и выполняется на пути `/verify-email` | account-credentials: «Смена неподтверждённого email» требует подтверждённый новый email, а Better Auth 1.7.29 сохраняет прежний флаг. Проверка пути не даёт подтвердить email при других обновлениях, например при OAuth-входе с `overrideUserInfoOnSignIn` |
| `hooks.before` для `/change-password` | подставляет `revokeOtherSessions: true` в тело | account-credentials: «Смена пароля» требует завершать остальные сессии независимо от того, что прислал клиент |

### D6. Лимит запросов восстановления и повторной отправки

`LoginAttemptLimiter` переиспользуется без изменений: второй экземпляр `recoveryAttempts` передаётся в `createAuth(deps)`. В `hooks.before` для путей `/request-password-reset` и `/send-verification-email` хук сначала вызывает `check(key)` и при блокировке бросает `APIError` `429` с кодом `TOO_MANY_ATTEMPTS` и `Retry-After`. Затем он сразу вызывает `recordFailure(key)`, потому что эти запросы не делятся на удачные и неудачные. Ключ строится так же, как для входа: IP из сокета и email из тела запроса. Счётчики входа и восстановления раздельные, чтобы запросы восстановления не блокировали вход.

Класс не переименовывается, чтобы не трогать модуль входа. Его JSDoc получает пояснение, что класс считает любые попытки по ключу.

### D7. Включение GitHub и `GET /api/auth-providers`

`GITHUB_CLIENT_ID` и `GITHUB_CLIENT_SECRET` в схеме env необязательны, но `superRefine` требует задать оба или ни одного, иначе приложение не запускается. `AppConfig.github` возвращает `{ clientId, clientSecret }` или `null`. Без ключей `socialProviders.github` не добавляется, и `sign-in/social` с `provider: "github"` отвечает ошибкой Better Auth.

Публичный контроллер `AuthProvidersController` в модуле `auth` отдаёт `GET /api/auth-providers` по схеме `authProvidersResponseSchema` (`{ github: boolean }`). Маршрут живёт вне `/api/auth/*`, потому что это пространство целиком принадлежит обработчику Better Auth.

Callback URL для OAuth App: `http://localhost:3000/api/auth/callback/github`, потому что браузер работает через прокси Vite (ADR 00).

### D8. Профиль при регистрации через GitHub

Опция провайдера `mapProfileToUser(profile)` возвращает:

- `name`: `profile.name` после trim, а если оно пустое, `profile.login`, обрезанное до `NAME_MAX_LENGTH`;
- `timezone`: значение `timezone` из `getOAuthState()`, если оно проходит `timezoneSchema`, иначе `UTC`.

Фронтенд передаёт таймзону браузера в `signIn.social({ additionalData: { timezone } })`. Значение приходит от клиента и не считается доверенным, поэтому оно проходит ту же схему, что и при регистрации по паролю. Аватар Better Auth берёт из `avatar_url` в поле `image`, которое отображено на `avatarUrl`.

### D9. Контракты

Изменения аддитивные: ни одна схема не переименовывается и не теряет поля.

| Экспорт | Содержимое |
| --- | --- |
| `forgotPasswordRequestSchema` | `email` по `emailSchema` |
| `resetPasswordRequestSchema` | `newPassword` по `passwordSchema` |
| `changePasswordRequestSchema` | `currentPassword` (непустая строка до 128 символов), `newPassword` по `passwordSchema` |
| `changeEmailRequestSchema` | `newEmail` по `emailSchema` |
| `authProvidersResponseSchema` | `{ github: boolean }` |
| `AUTH_ERROR_CODES` | добавляются `INVALID_TOKEN`, `INVALID_PASSWORD`, `EMAIL_ALREADY_VERIFIED`, `CREDENTIAL_ACCOUNT_NOT_FOUND` |
| `OAUTH_ERROR_CODES` и `oauthErrorCodeSchema` | `account_not_linked`, `signup_disabled`, `email_not_found`, `email_not_verified`, `account_already_linked_to_different_user`, `unable_to_link_account` |

Коды OAuth записаны в нижнем регистре, потому что Better Auth передаёт их в query-параметре `error` именно так. Остальные коды из query фронтенд показывает общим текстом.

### D10. Фронтенд

Интерфейс минимальный: shadcn-компоненты, которые уже есть, без новых макетов.

| Слой | Слайс | Содержимое |
| --- | --- | --- |
| `entities` | `session` | `authProvidersQuery` (`GET /api/auth-providers`), `linkedAccountsQuery` (`authClient.listAccounts`), тексты для новых кодов в `auth-error-text.ts` и функция `oauthErrorText(code)` |
| `features` | `sign-in-with-github` | кнопка с режимом `sign-in` или `sign-up`: `signIn.social` с `callbackURL: '/onboarding'`, `newUserCallbackURL: '/onboarding'`, `errorCallbackURL` текущей страницы, `requestSignUp: true` только в режиме `sign-up` и таймзоной браузера в `additionalData` |
| `features` | `forgot-password`, `reset-password` | формы на `requestPasswordReset` и `resetPassword` |
| `features` | `email-verification` | баннер «Email не подтверждён» с повторной отправкой и сообщение о результате по query `emailVerified` и `error` |
| `features` | `change-password`, `change-email` | формы; кнопка «Задать пароль» входит в `change-password` и вызывает `requestPasswordReset` для своего email |
| `features` | `link-github` | кнопка `linkSocial` с `callbackURL: '/onboarding'` и `errorCallbackURL: '/onboarding'` |
| `widgets` | `security-settings` | блок «Безопасность»: способы входа и фичи `link-github`, `change-email`, `change-password` |
| `pages` | `forgot`, `reset` | новые страницы |
| `pages` | `onboarding` | баннер подтверждения и виджет `security-settings` |
| `pages` | `login`, `signup` | кнопка GitHub, ссылка «Забыли пароль?», сообщения по query `error` и `passwordReset` |
| `app` | `routes.tsx` | маршруты `/forgot` и `/reset/:token` вне `requireUser` и `requireGuest` |

Callback URL подтверждения email задаётся при регистрации (`callbackURL: '/onboarding?emailVerified=true'`) и при повторной отправке. При ошибке Better Auth добавляет к нему `error=<код>`, и баннер показывает текст ошибки вместо успеха. Без сессии `/onboarding` перенаправит на вход и вернёт пользователя обратно с тем же query, поэтому отдельная страница результата не нужна.

### D11. Тестирование OAuth без GitHub

В integration-тестах бэкенда MSW (`setupServer` из `msw/node`) перехватывает три адреса GitHub: `POST https://github.com/login/oauth/access_token`, `GET https://api.github.com/user` и `GET https://api.github.com/user/emails`. Хелпер `test/github-oauth.ts` задаёт профиль и список email для теста и проходит поток через supertest-агент:

1. `POST /api/auth/sign-in/social` (или `/api/auth/link-social` с сессией) с `Origin`, ответ содержит `url` провайдера;
2. из `url` берётся параметр `state`;
3. `GET /api/auth/callback/github?code=test&state=<state>` с cookie агента, ответ является редиректом, и тест проверяет `Location` и `Set-Cookie`.

Остальные запросы MSW пропускает (`onUnhandledRequest: 'bypass'`), поэтому supertest работает как раньше. Этот тест выполняет требование ADR 00 о проверке OAuth при `storeIdentifier: "hashed"`. `test/setup-env.ts` задаёт фиктивные ключи GitHub, а `createTestApp({ github: false })` подменяет `AppConfig.github` на `null` так же, как сейчас подменяется `nodeEnv`.

Живой проверки OAuth нет: ни e2e, ни ручного прогона. Это решение автора проекта.

### D12. Тестирование писем

- `createTestApp` по умолчанию подменяет `MailQueue` на `RecordingMailQueue`. Тест получает его через `app.get(MailQueue)` и достаёт ссылку из последнего письма на нужный адрес.
- `pg-boss-mail-queue.int-spec.ts` собирает `MailModule` с настоящим pg-boss на PostgreSQL из Testcontainers, подменяет `MailTransport` на `InMemoryMailTransport` и сокращает задержки через `MailQueueOptions`. Он проверяет доставку, повтор, пять попыток, удаление выполненной задачи (запросом к таблицам схемы `pgboss`) и отказ от некорректного payload.
- Сроки ссылок проверяются без ожидания. Токен подтверждения email является JWT, поэтому тест сдвигает часы через `vi.useFakeTimers({ toFake: ['Date'] })`. Токен восстановления хранится в `verifications`, поэтому тест сдвигает `expires_at` через Prisma.
- e2e читает письма через HTTP API Mailpit (`support/mailpit.ts`): поиск по адресу получателя и извлечение ссылки из текста письма.

### D13. Документы

- **ADR 03** «Очередь фоновых задач на pg-boss»: контекст (письма сейчас, пересчёт Пульса с debounce в M4), решение, рассмотренные альтернативы из D2, условия пересмотра (появление Redis, вынос сервиса) и порт `MailQueue` как граница замены. ADR добавляется в реестр `docs/decisions/README.md`.
- **ADR 00**: правило 8 фиксирует выбор GitHub, в таблицу настроек добавляются `requireLocalEmailVerified`, `allowDifferentEmails` и `encryptOAuthTokens`, а правило 5 упоминает `/send-verification-email`.
- **ADR 01**: пункт о пересмотре правила `micro-use-queues` получает ссылку на ADR 03.
- **PRD**: AUTH-05 уточняется («провайдер GitHub; аккаунт связывается автоматически, только если email подтверждён и провайдером, и в Takt»), а в историю версий добавляется строка 1.5.

## Risks / Trade-offs

- [Недокументированная опция `requireLocalEmailVerified` может исчезнуть или поменять значение по умолчанию при обновлении Better Auth] → Опция задана явно, версия закреплена, а integration-тест сценария «Email в Takt не подтверждён» упадёт при изменении поведения.
- [pg-boss доставляет задачу at-least-once, поэтому письмо может прийти дважды] → Для подтверждения и восстановления это безвредно.
- [Payload задачи содержит ссылку с токеном в открытом виде, хотя `verifications` хранит токены хешами] → Выполненные задачи удаляются сразу, упавшие хранятся 7 дней, а сами ссылки истекают через 1 или 24 часа.
- [pg-boss открывает собственный пул соединений к PostgreSQL] → Нагрузка локальная. Размер пула можно ограничить опцией pg-boss.
- [Запрос восстановления для существующего email на одну вставку в БД медленнее, чем для неизвестного] → Разница в миллисекунды на фоне argon2 и сети. Для локального окружения это принято.
- [Основной email на GitHub может быть не подтверждён, хотя другой подтверждён] → Better Auth берёт основной адрес, поэтому такой пользователь получит отказ. Это редкий случай, и сообщение подсказывает подтвердить email на GitHub.
- [MSW в бэкенде перехватывает весь исходящий HTTP процесса] → Сервер запускается только в integration-тестах OAuth и пропускает неизвестные запросы.
- [Изменение большое: почта, три потока писем, OAuth и привязка] → Группы задач идут вертикальными срезами, а каждый сегмент workspace коммитится отдельно (takt-apply).

## Migration Plan

Миграции Prisma нет. При первом запуске бэкенд создаёт схему `pgboss`. Разработчику после обновления ничего задавать не нужно, потому что SMTP по умолчанию указывает на Mailpit, а без ключей GitHub вход через него просто выключен. Ключи GitHub добавляются по инструкции из последней задачи. Существующие пользователи остаются с неподтверждённым email, видят баннер и могут отправить письмо повторно. Откат выполняется откатом кода и `DROP SCHEMA pgboss CASCADE`.

## Test seams

Уровни: «контракты» (тест схемы в `@takt/contracts`), «domain unit» (чистая функция или тип домена), «use case unit» (use case на fake-адаптерах из `testing/`), «backend integration» (supertest через `createTestApp()` или модуль на PostgreSQL в Testcontainers), «frontend component» (Testing Library и MSW), «e2e» (Playwright с Mailpit).

| Требование | Сценарии | Workspace | Публичный интерфейс | Уровень |
| --- | --- | --- | --- | --- |
| mail-delivery: Состав писем | Письмо подтверждения email, Письмо восстановления пароля, Письмо подтверждения смены email | backend | `render()` производных классов `MailMessage` | domain unit |
| mail-delivery: Асинхронная отправка писем | Письмо доставляется после постановки в очередь | backend | `DeliverMailUseCase.execute` на `InMemoryMailTransport` | use case unit |
| mail-delivery: Асинхронная отправка писем | Запрос не ждёт почтовый сервер | backend | `PgBossMailQueue.enqueue` при транспорте, который всегда падает | backend integration |
| mail-delivery: Повтор доставки при сбое | все сценарии | backend | `PgBossMailQueue` с `InMemoryMailTransport`, который падает N раз | backend integration |
| mail-delivery: Хранение писем в очереди | Доставленное письмо не остаётся в очереди | backend | `PgBossMailQueue`, проверка таблиц схемы `pgboss` | backend integration |
| mail-delivery: Состав писем | Некорректная задача не отправляется | backend | задача с неверным payload в очереди `mail` | backend integration |
| mail-delivery: Состав писем | Некорректная задача не отправляется | backend | `MailMessage.fromPayload(payload)` | domain unit |
| mail-delivery: Письма в локальном окружении | Письмо видно в перехватчике | e2e | регистрация через API и поиск письма в Mailpit | e2e |
| email-verification: Письмо подтверждения после регистрации по паролю | Регистрация отправляет письмо | backend | `POST /api/auth/sign-up/email`, `RecordingMailQueue`, `GET /api/me` | backend integration |
| email-verification: Подтверждение email по ссылке | все сценарии | backend | `GET` ссылки из `RecordingMailQueue`, затем `GET /api/me` | backend integration |
| email-verification: Подтверждение email по ссылке | Успешное подтверждение | e2e | регистрация через форму, ссылка из Mailpit, баннер исчезает | e2e |
| email-verification: Повторная отправка письма подтверждения | все сценарии | backend | `POST /api/auth/send-verification-email` | backend integration |
| email-verification: Лимит повторной отправки письма подтверждения | Шестой запрос блокируется | backend | `POST /api/auth/send-verification-email` | backend integration |
| email-verification: Статус подтверждения в интерфейсе | все сценарии | frontend | `OnboardingPage` с фичей `email-verification` | frontend component |
| account-credentials: Запрос восстановления пароля | все сценарии | contracts | `forgotPasswordRequestSchema.safeParse` (нижний регистр email) | контракты |
| account-credentials: Запрос восстановления пароля | все сценарии | backend | `POST /api/auth/request-password-reset`, `RecordingMailQueue` | backend integration |
| account-credentials: Сброс пароля по ссылке | Пароль вне допустимой длины | contracts | `resetPasswordRequestSchema.safeParse` | контракты |
| account-credentials: Сброс пароля по ссылке | все сценарии | backend | `POST /api/auth/reset-password`, затем `POST /api/auth/sign-in/email` и `GET /api/me` | backend integration |
| account-credentials: Сброс пароля по ссылке | Успешный сброс | e2e | «Забыли пароль?», ссылка из Mailpit, новый пароль, вход | e2e |
| account-credentials: Лимит запросов восстановления пароля | все сценарии | backend | `POST /api/auth/request-password-reset` | backend integration |
| account-credentials: Смена пароля | все сценарии | contracts | `changePasswordRequestSchema.safeParse` | контракты |
| account-credentials: Смена пароля | все сценарии | backend | `POST /api/auth/change-password` | backend integration |
| account-credentials: Смена неподтверждённого email | все сценарии | contracts | `changeEmailRequestSchema.safeParse` | контракты |
| account-credentials: Смена неподтверждённого email | все сценарии | backend | `POST /api/auth/change-email`, ссылка из `RecordingMailQueue`, `GET /api/me` | backend integration |
| account-credentials: Смена подтверждённого email | все сценарии | backend | `POST /api/auth/change-email`, две ссылки из `RecordingMailQueue` | backend integration |
| account-credentials: Смена подтверждённого email | Смена с подтверждением со старого адреса | e2e | форма смены email, две ссылки из Mailpit, новый email на онбординге | e2e |
| account-credentials: Способы входа пользователя | все сценарии | backend | `GET /api/auth/list-accounts` | backend integration |
| account-credentials: Привязка GitHub из сессии | все сценарии | backend | `POST /api/auth/link-social` и колбэк с MSW (D11) | backend integration |
| account-credentials: Блок «Безопасность» на странице онбординга | все сценарии | frontend | `OnboardingPage` с виджетом `security-settings` | frontend component |
| account-credentials: Страницы восстановления пароля | Ошибка длины пароля под полем | frontend | `ResetPage` | frontend component |
| account-credentials: Страницы восстановления пароля | все сценарии | frontend | `ForgotPage`, `ResetPage`, `LoginPage` | frontend component |
| authentication: Доступность входа через GitHub | Задан только один ключ | backend | `envSchema.safeParse` | unit |
| authentication: Доступность входа через GitHub | GitHub включён, GitHub выключен | contracts | `authProvidersResponseSchema.safeParse` | контракты |
| authentication: Доступность входа через GitHub | GitHub включён, GitHub выключен | backend | `GET /api/auth-providers`, `POST /api/auth/sign-in/social`, `createTestApp({ github: false })` | backend integration |
| authentication: Регистрация через GitHub | все сценарии | backend | `POST /api/auth/sign-in/social` с `requestSignUp: true` и колбэк с MSW (D11) | backend integration |
| authentication: Вход через GitHub | все сценарии | backend | `POST /api/auth/sign-in/social` и колбэк с MSW | backend integration |
| authentication: Связывание аккаунтов при входе через GitHub | все сценарии | backend | `POST /api/auth/sign-in/social` и колбэк с MSW, пользователь подготовлен через Prisma | backend integration |
| authentication: Хранение токенов GitHub | Токен не хранится в открытом виде | backend | колбэк с MSW, проверка `accounts` через Prisma | backend integration |
| authentication: Ошибки входа через GitHub в интерфейсе | все сценарии | contracts | `oauthErrorCodeSchema.safeParse` | контракты |
| authentication: Ошибки входа через GitHub в интерфейсе | все сценарии | frontend | `LoginPage`, `SignupPage` с query `error` | frontend component |
| authentication: Форма регистрации | Регистрация через GitHub из формы, Кнопка GitHub скрыта | frontend | `SignupPage` с MSW для `/api/auth-providers` и `POST /api/auth/sign-in/social`, обработчик проверяет тело запроса | frontend component |
| authentication: Форма входа | Ссылка восстановления пароля, Вход через GitHub из формы, Сообщение после сброса пароля | frontend | `LoginPage` | frontend component |
| access-control: API закрыт сессией по умолчанию | Публичный список способов входа | backend | `GET /api/auth-providers` без cookie | backend integration |
| access-control: Доступ к страницам по сессии | Страницы восстановления пароля без ограничений по сессии | frontend | `createRoutes` через `renderWithProviders` с MSW для `/api/me` | frontend component |

Сценарии `authentication` и `access-control`, которые не меняются, остаются покрыты тестами прошлого изменения.
