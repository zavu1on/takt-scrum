# Design

## Context

Мотивация описана в `proposal.md`, поведение описано в `specs/authentication` и `specs/access-control`. Стек и обязательные настройки Better Auth зафиксированы в ADR 00, раздел «Аутентификация», и здесь не повторяются.

Текущее состояние, которое влияет на подход:

- `schema.prisma` пустая, миграций нет. Это изменение создаёт первую миграцию.
- `main.ts` и `test/create-test-app.ts` создают приложение независимо друг от друга, а `configureApp` подключает только helmet, pipe, фильтр и Swagger.
- На фронтенде `routes` и `queryClient` являются синглтонами модуля, а `/` показывает `HomePage` с виджетом health. На эту страницу опираются `app.test.tsx` и `e2e/tests/smoke.spec.ts`.
- Поведение Better Auth 1.7.29 проверено по исходникам пакета. Ниже факты, на которые опирается дизайн:
  - `rememberMe` по умолчанию равен `true`. При `false` сессия создаётся на 24 часа, cookie остаётся без `Max-Age`, ставится подписанная cookie `dont_remember`, а `getSession` такую сессию не продлевает;
  - серверный вызов `auth.api.getSession({ headers, returnHeaders: true })` возвращает `{ headers, response }`, и в `headers` лежит `Set-Cookie` продлённой сессии;
  - флаг `secure` у cookie задаётся вместе с префиксом `__Secure-`, но `advanced.defaultCookieAttributes` применяется после него и может переопределить только флаг;
  - при `NODE_ENV=test` проверка origin по умолчанию выключена (`skipOriginCheck: isTest()`), а встроенный rate limit по умолчанию включён только в production;
  - IP клиента Better Auth берёт только из заголовков (по умолчанию `x-forwarded-for`), а в development и test без заголовка подставляет `127.0.0.1`;
  - при занятом email регистрация отвечает `422` с кодом `USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL`, при неверных данных вход отвечает `401` с кодом `INVALID_EMAIL_OR_PASSWORD`;
  - у дополнительных полей пользователя есть `validator.input`, который принимает Standard Schema, то есть Zod-схему.

## Goals / Non-Goals

**Goals:**

- Сделать модуль `auth` единственной точкой, через которую бэкенд узнаёт текущего пользователя, чтобы следующие изменения M1 (организации, членство) строили свои guards поверх него.
- Сделать так, чтобы integration-тесты проверяли ту же конфигурацию Better Auth, что работает при `pnpm dev:backend`, включая проверку origin.
- Дать фронтенду один источник истины о сессии (`GET /api/me` в TanStack Query) и один способ защитить маршрут (loader).

**Non-Goals:**

- Фильтр, который переводит `APIError` из серверных вызовов `auth.api.*` в формат `ApiError`. В этом изменении ни один маршрут Nest не вызывает мутирующие методы `auth.api`, а `getSession` при отсутствии сессии возвращает `null` и не бросает исключение. Фильтр появится вместе с первым таким маршрутом.
- Глобальная обработка `401` от любых запросов фронтенда (перенаправление на вход из `QueryCache.onError`). В этом изменении единственный защищённый запрос делает loader, который сам перенаправляет на вход.
- Проверка пароля по HIBP, подтверждение email, сброс пароля, OAuth, удаление аккаунта, профиль, i18n.
- Отказ от `@nestjs/throttler`. Глобальный `ThrottlerGuard` остаётся для маршрутов Nest.

## Decisions

### D1. Модуль `apps/backend/src/auth/` без слоёв DDD

`auth` лежит рядом с `config`, `prisma` и `health` и является единственным модулем бэкенда, который не делится на слои `domain`, `application`, `infrastructure` и `presentation`. Модуль служит обвязкой Better Auth, а не доменом: правила регистрации и входа принадлежат библиотеке, и слои дали бы только пробрасывающий код. Исключение записывается в `apps/backend/CLAUDE.md`, чтобы исполнители не раскладывали модуль по слоям и не брали его за образец для bounded context'ов.

Структура модуля:

```
src/auth/
+-- auth.module.ts                  # provides AUTH, guards, controller
+-- create-auth.ts                  # createAuth(deps): betterAuth({...})
+-- auth.constants.ts               # AUTH injection token
+-- client-ip.middleware.ts         # x-forwarded-for := socket address
+-- origin.guard.ts                 # D6
+-- session.guard.ts                # D5
+-- public.decorator.ts             # @Public()
+-- current-user.decorator.ts       # @CurrentUser()
+-- me.controller.ts                # GET /api/me
+-- login-attempts/
    +-- login-attempt-limiter.ts    # D7, pure class
    +-- login-attempt-limiter.spec.ts
```

Генератор UUID v7 кладётся в `src/shared/domain/id.ts`, потому что его будут использовать и доменные модули. Для генерации используется пакет `uuid` (`v7`).

Альтернатива: bounded context `identity` со слоями. Её отклонили, потому что домена у идентификации в этом изменении нет, а профиль и удаление аккаунта (AUTH-06, AUTH-08) получат свой контекст `users`, когда появятся их правила.

### D2. Создание приложения и порядок middleware

Опции создания приложения задаются одной константой `APP_OPTIONS = { bodyParser: false, bufferLogs: true }`, которую используют `main.ts` и `createTestApp`. `configureApp` монтирует обработчики в таком порядке:

```
/api/auth/*  -> clientIpMiddleware -> toNodeHandler(auth)      (no JSON parser, no Nest guards)
/api/*       -> express.json() -> ThrottlerGuard -> OriginGuard -> SessionGuard -> controller
```

Экземпляр `auth` достаётся из DI (`app.get(AUTH)`), поэтому колбэки Better Auth получают сервисы через `createAuth(deps)`.

Альтернатива: отдельная функция `createApp()`, которая создаёт и настраивает приложение целиком. Её отклонили, потому что `createTestApp` создаёт приложение через `Test.createTestingModule`, чтобы подменять провайдеры, и общая функция не смогла бы покрыть оба пути.

### D3. Конфигурация Better Auth сверх ADR 00

Настройки из таблицы ADR 00 применяются без изменений. Это изменение добавляет следующие:

| Настройка | Значение | Зачем |
| --- | --- | --- |
| `advanced.disableOriginCheck` | `false` явно | При `NODE_ENV=test` проверка по умолчанию выключена, а integration-тесты должны проверять рабочую конфигурацию |
| `advanced.defaultCookieAttributes.secure` | `nodeEnv === 'production'` | Флаг `Secure` только в production и без префикса `__Secure-` (`authentication`: «Атрибуты cookie сессии») |
| `advanced.ipAddress.ipAddressHeaders` | `['x-forwarded-for']` | Заголовок перезаписывает `clientIpMiddleware` (D7) |
| `session.updateAge` | 1 день | Значение по умолчанию, записанное явно, потому что от него зависят сценарии продления |
| `emailAndPassword.minPasswordLength` / `maxPasswordLength` | константы из `@takt/contracts` | Одно правило для формы и сервера |
| `emailAndPassword.autoSignIn`, `requireEmailVerification` | `true`, `false` | US-01 и AUTH-03: после регистрации пользователь сразу работает |
| `user.fields.image` | `avatarUrl` | Встроенное поле Better Auth получает имя из PRD |
| `user.additionalFields` | `timezone` (`input: true`, `validator.input` из контрактов), `locale` и `theme` (`input: false`, значения по умолчанию), `deletedAt` (`input: false`, `returned: false`) | Поля профиля из PRD |
| `rateLimit.customRules` | `/sign-in/email` и `/sign-up/email`: 60 секунд, `AUTH_RATE_LIMIT_MAX` запросов (по умолчанию 20) | Встроенное правило 3 запроса за 10 секунд срабатывает на e2e и integration-тестах, потому что все запросы идут с одного IP. Перебор паролей ограничивает AUTH-09 |
| `hooks.before`, `hooks.after` | счётчик AUTH-09 | D7 |

Имя пользователя обрезается по краям и проверяется по длине схемой из контрактов в `hooks.before` для `/sign-up/email`, потому что встроенная проверка Better Auth не ограничивает длину имени.

### D4. Схема БД

Модели `User`, `Session`, `Account` и `Verification` описываются в `schema.prisma` с именами полей Better Auth в camelCase. Колонки переводятся в snake_case через `@map`, таблицы получают имена `users`, `sessions`, `accounts` и `verifications` через `@@map`. Все идентификаторы и внешние ключи имеют тип `@db.Uuid`, отметки времени имеют тип `@db.Timestamptz`.

| Таблица | Колонки | Ограничения и индексы |
| --- | --- | --- |
| `users` | `id`, `email`, `name`, `email_verified`, `avatar_url?`, `timezone`, `locale`, `theme`, `created_at`, `updated_at`, `deleted_at?` | `UNIQUE(email)` |
| `sessions` | `id`, `user_id`, `token`, `expires_at`, `ip_address?`, `user_agent?`, `created_at`, `updated_at` | `UNIQUE(token)`, индекс `user_id`, `ON DELETE CASCADE` |
| `accounts` | `id`, `user_id`, `provider_id`, `account_id`, `password?`, `access_token?`, `refresh_token?`, `id_token?`, `access_token_expires_at?`, `refresh_token_expires_at?`, `scope?`, `created_at`, `updated_at` | `UNIQUE(provider_id, account_id)` из PRD, индекс `user_id`, `ON DELETE CASCADE` |
| `verifications` | `id`, `identifier`, `value`, `expires_at`, `created_at`, `updated_at` | индекс `identifier` |

`locale` и `theme` хранятся как `text` с проверкой на уровне контрактов, а не как enum PostgreSQL, потому что новое значение enum в PostgreSQL требует миграции. Колонка пароля в `accounts` называется `password`, как ожидает Better Auth, а PRD называет её `password_hash`. Имя из Better Auth выбрано, чтобы не переопределять поле адаптера. Модели сверяются с выводом `pnpm dlx auth@1.7.29 generate` во временный файл, как требует `apps/backend/CLAUDE.md`.

### D5. Глобальный `SessionGuard`

Guard пропускает маршруты с `@Public()`. Для остальных он вызывает `auth.api.getSession({ headers, returnHeaders: true })`, переносит все `Set-Cookie` из полученных заголовков в ответ Express и кладёт `{ user, session }` в request. Без сессии guard бросает `UnauthorizedException`, и `AllExceptionsFilter` отдаёт `401` в формате `ApiError`. Guard добавляет `user_id` в контекст логгера через `PinoLogger.assign`, чтобы все последующие логи запроса содержали его (NFR-OBS-01).

Guards регистрируются через `APP_GUARD` в порядке `ThrottlerGuard`, `OriginGuard`, `SessionGuard`. Поэтому чужой запрос получает `403` раньше, чем `401`, а лимит срабатывает раньше обоих.

Альтернатива: фронтенд периодически вызывает `/api/auth/get-session`, и продление происходит там. Её отклонили, потому что продление тогда зависело бы от фронтенда, а не от любого обращения к API.

### D6. `OriginGuard` для маршрутов Nest

Guard проверяет методы `POST`, `PUT`, `PATCH` и `DELETE`. Доверенный origin один: origin из `BETTER_AUTH_URL`. Правила описаны в требовании «Проверка источника небезопасных запросов». На `/api/auth/*` guard не действует, потому что туда не доходят guards Nest, а эти маршруты защищает проверка origin самого Better Auth.

Запрос без `Origin` и без `Sec-Fetch-Site` пропускается: браузеры отправляют `Origin` во всех `POST`-запросах fetch, поэтому такой запрос пришёл не из браузера и не может нести cookie жертвы. В этом изменении у Nest нет мутирующих маршрутов, поэтому integration-тест подключает тестовый контроллер с `POST` только в своём тестовом модуле.

Альтернатива: CSRF-токен (double submit cookie). Её отклонили, потому что для API, к которому обращается только SPA того же origin, проверки `Origin` и Fetch Metadata достаточно, а токен потребовал бы поддержки на фронтенде.

### D7. Счётчик неудачных попыток входа

`LoginAttemptLimiter` является классом без зависимостей от NestJS и Better Auth. Часы передаются в конструктор (`now: () => number`). Методы класса: `check(key)` возвращает `{ allowed, retryAfterSeconds }`, `recordFailure(key)` и `reset(key)`. Ключ равен `${ip}|${email.toLowerCase()}`. Окно скользящее: попытка блокируется, если за последние 15 минут было 5 неудач, а `Retry-After` равен времени до момента, когда самая старая из них выйдет из окна. Устаревшие ключи удаляются при обращении, поэтому память не растёт без ограничений.

Счётчик подключается хуками Better Auth для пути `/sign-in/email`:

- `hooks.before` вызывает `check` и при блокировке бросает `APIError` со статусом `429`, кодом `TOO_MANY_ATTEMPTS` и заголовком `Retry-After`;
- `hooks.after` смотрит на `ctx.context.returned`: при ошибке `INVALID_EMAIL_OR_PASSWORD` вызывает `recordFailure`, при успешном входе вызывает `reset`. Ошибки проверки формата не считаются.

IP берётся из адреса TCP-соединения. Better Auth читает IP только из заголовков, а `x-forwarded-for` клиент может подделать и получать новый счётчик на каждый вымышленный IP. Поэтому `clientIpMiddleware` перед обработчиком Better Auth перезаписывает `x-forwarded-for` значением `req.socket.remoteAddress`. Через прокси Vite этот адрес всегда `127.0.0.1`, и ключ фактически сводится к email. Это принятое ограничение локального окружения.

### D8. Контракты

Новая область `packages/contracts/src/auth/auth.ts` добавляется аддитивно, существующие схемы не меняются и не переименовываются.

| Экспорт | Содержимое |
| --- | --- |
| `PASSWORD_MIN_LENGTH`, `PASSWORD_MAX_LENGTH`, `NAME_MAX_LENGTH` | 8, 128, 64 |
| `emailSchema` | trim, нижний регистр, формат email, не длиннее 254 символов |
| `passwordSchema`, `userNameSchema` | ограничения длины, имя обрезается по краям |
| `timezoneSchema` | IANA-таймзона, проверка через `Intl.DateTimeFormat` с `timeZone`, потому что `Intl.supportedValuesOf` не содержит `UTC` и псевдонимы |
| `localeSchema`, `themeSchema` и константы `LOCALES`, `THEMES` | `ru`, `en` и `system`, `light`, `dark` |
| `signUpRequestSchema` | `name`, `email`, `password`, `timezone` |
| `signInRequestSchema` | `email`, `password`, `rememberMe` |
| `currentUserResponseSchema` | `id` (UUID), `email`, `name`, `emailVerified`, `avatarUrl` (nullable), `timezone`, `locale`, `theme` |
| `authErrorCodeSchema` и `AUTH_ERROR_CODES` | `INVALID_EMAIL_OR_PASSWORD`, `USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL`, `TOO_MANY_ATTEMPTS`, `PASSWORD_TOO_SHORT`, `PASSWORD_TOO_LONG`, `INVALID_EMAIL`, `INVALID_NAME` (собственный код хука `/sign-up/email`, D3) |
| `userAdditionalFields` | описание полей `timezone`, `locale`, `theme` для `inferAdditionalFields` в виде простого объекта без импорта Better Auth |

Тест контрактов проверяет, что ключи `userAdditionalFields` входят в `currentUserResponseSchema`.

### D9. Фронтенд

Затронутые слои и слайсы FSD:

| Слой | Слайс или сегмент | Содержимое |
| --- | --- | --- |
| `shared` | `api/auth-client.ts` | `createAuthClient` с `inferAdditionalFields(userAdditionalFields)` и `baseURL` текущего origin |
| `shared` | `lib/safe-redirect-path.ts` | возвращает путь, только если он начинается с одного `/` и не содержит `//` и `\` в начале, иначе `null` |
| `shared` | `ui/password-input.tsx` | поле пароля с кнопкой «Показать пароль» / «Скрыть пароль» поверх `Input` из shadcn |
| `shared` | `ui/` | компоненты shadcn `input`, `label`, `checkbox`, `field` через CLI |
| `entities` | `session` | `sessionKeys`, `currentUserQuery` (`GET /api/me`, на `401` возвращает `null`), `useCurrentUser` |
| `features` | `sign-up`, `sign-in`, `sign-out` | формы на React Hook Form со схемами из контрактов, вызовы `authClient`, перевод кодов ошибок в тексты |
| `pages` | `login`, `signup`, `onboarding` | страницы, которые компонуют фичи |
| `app` | `routes.tsx`, `route-guards.ts`, `guest-layout.tsx` | `createRoutes(queryClient)`, loader'ы `requireUser`, `requireGuest` и `redirectFromRoot` |

Loader'ы вызывают `queryClient.fetchQuery({ ...currentUserQuery, staleTime: 0 })`, чтобы переход на защищённую страницу всегда проверял сессию на сервере. `requireUser` при `null` бросает `redirect('/login?redirectTo=<path+search>')`, `requireGuest` при наличии пользователя бросает `redirect('/onboarding')`. После входа фича удаляет запросы `sessionKeys` из кэша и переходит на `safeRedirectPath(redirectTo) ?? '/onboarding'`. После выхода фича вызывает `queryClient.clear()` и переходит на `/login`.

`routes` превращается в `createRoutes(queryClient)`. Это ломает `app/providers.tsx` и `test/render.tsx`, и оба файла обновляются в той же задаче: `renderWithProviders` передаёт свой `QueryClient` и в провайдер, и в роутер.

`HomePage` и `features/health` удаляются, потому что `/` больше их не показывает, а других потребителей у них нет. Тесты `app.test.tsx` про статус API удаляются, тесты темы и страницы 404 переписываются на `/login`. В `e2e/tests/smoke.spec.ts` тест статуса API на главной удаляется, а тест темы открывает `/login`. Проверку `/api/health` через Swagger e2e-тест сохраняет.

Тексты ошибок форм:

| Код | Текст |
| --- | --- |
| `USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL` | «Пользователь с таким email уже зарегистрирован» |
| `INVALID_EMAIL_OR_PASSWORD` | «Неверный email или пароль» |
| `TOO_MANY_ATTEMPTS` | «Слишком много попыток входа. Попробуйте позже» |
| прочие | «Не удалось выполнить запрос. Попробуйте ещё раз» |

### D10. Окружение

В `env.ts` и `.env.example` добавляются `BETTER_AUTH_SECRET` (не короче 32 символов), `BETTER_AUTH_URL` (URL, по умолчанию `http://localhost:3000`) и `AUTH_RATE_LIMIT_MAX` (целое, по умолчанию 20). `test/setup-env.ts` задаёт тестовый секрет и `AUTH_RATE_LIMIT_MAX=1000`. Джоба `e2e` в `ci.yml` получает `BETTER_AUTH_SECRET` и `BETTER_AUTH_URL` в `env`. Секрет для CI не является настоящим секретом, потому что окружение локальное и данные тестовые, поэтому он записывается прямо в workflow.

## Risks / Trade-offs

- [Сессия без «Запомнить меня» обрывается через 24 часа даже у активного пользователя] → Поведение Better Auth принято и описано в спецификации. Обходить его патчами библиотеки не стоит.
- [Ключ AUTH-09 через прокси Vite сводится к email, поэтому злоумышленник может заблокировать вход чужому email на 15 минут] → Для локального проекта это допустимо. При публичном развёртывании нужен доверенный прокси и `trustedProxies`.
- [Счётчик в памяти сбрасывается при перезапуске бэкенда] → Принято: процесс один, окружение локальное.
- [`AUTH_RATE_LIMIT_MAX=20` ослабляет встроенный лимитер Better Auth] → Перебор паролей ограничивает AUTH-09, а встроенный лимитер остаётся защитой от массовой регистрации.
- [Better Auth часто выпускает релизы и меняет коды ошибок, например код занятого email уже сменился на `USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL`] → Версия закреплена, коды перечислены в контрактах, а integration-тесты проверяют коды в ответах.
- [Модели Better Auth в `schema.prisma` расходятся с ожиданиями адаптера] → Сверка с выводом `auth generate` и integration-тесты регистрации и входа на реальном PostgreSQL.
- [`fetchQuery` со `staleTime: 0` делает запрос `/api/me` на каждый переход в защищённый раздел] → Локально это дёшево, и каждый такой запрос заодно продлевает сессию.

## Migration Plan

Данных пользователей ещё нет, поэтому миграция одна (`init_auth`) и создаёт четыре таблицы. Откат на этапе разработки выполняется `prisma migrate reset`. Разработчику после обновления нужно добавить три новые переменные в `.env.development` по `.env.example` и выполнить `pnpm --filter @takt/backend db:migrate`.

## Test seams

Уровни: «контракты» (тест схемы в `@takt/contracts`), «unit» (чистый класс бэкенда), «backend integration» (supertest через `createTestApp()` на PostgreSQL в Testcontainers), «frontend component» (Testing Library и MSW), «e2e» (Playwright).

Integration-тесты используют `supertest.agent` для хранения cookie, добавляют `Origin: http://localhost:3000` к запросам, которые несут cookie, и создают пользователей с уникальными email. Сценарии со временем (продление, истечение, окно AUTH-09) на уровне integration готовят состояние, сдвигая `expires_at` и `updated_at` сессии через Prisma, а не ждут реального времени.

| Требование | Сценарии | Workspace | Публичный интерфейс | Уровень |
| --- | --- | --- | --- | --- |
| authentication: Регистрация по email и паролю | Пароль вне допустимой длины, Пустое или слишком длинное имя, Некорректный email, Неизвестная таймзона, Email сохраняется в нижнем регистре | contracts | `signUpRequestSchema.safeParse` | контракты |
| authentication: Регистрация по email и паролю | все сценарии | backend | `POST /api/auth/sign-up/email`, затем `GET /api/me` | backend integration |
| authentication: Хранение пароля | Пароль хранится хешем argon2id | backend | `POST /api/auth/sign-up/email`, проверка `accounts` через Prisma | backend integration |
| authentication: Вход по email и паролю | все сценарии | backend | `POST /api/auth/sign-in/email` | backend integration |
| authentication: Атрибуты cookie сессии | Cookie вне production, Cookie в production | backend | `POST /api/auth/sign-in/email`, заголовок `Set-Cookie` (production через `AppConfig` с `NODE_ENV=production`) | backend integration |
| authentication: Запомнить меня | все сценарии | backend | `POST /api/auth/sign-in/email`, `POST /api/auth/sign-up/email`, `GET /api/me` | backend integration |
| authentication: Продление запомненной сессии при активности | все сценарии | backend | `GET /api/me` через `SessionGuard` | backend integration |
| authentication: Выход | Выход завершает сессию | backend | `POST /api/auth/sign-out`, затем `GET /api/me` | backend integration |
| authentication: Выход | Выход из интерфейса | frontend | `OnboardingPage` с фичей `sign-out` | frontend component |
| authentication: Выход | Выход из интерфейса | e2e | вход, «Выйти», повторное открытие `/onboarding` | e2e |
| authentication: Лимит неудачных попыток входа | Окно истекает, Успешный вход обнуляет счётчик, Лимит не затрагивает другой email, Шестая попытка блокируется | backend | `LoginAttemptLimiter` с фейковыми часами | unit |
| authentication: Лимит неудачных попыток входа | Шестая попытка блокируется даже с верным паролем, Лимит не затрагивает другой email | backend | `POST /api/auth/sign-in/email` | backend integration |
| authentication: Форма регистрации | все сценарии | frontend | `SignupPage` | frontend component |
| authentication: Форма регистрации | Успешная регистрация из формы | e2e | регистрация через форму до страницы онбординга | e2e |
| authentication: Форма входа | все сценарии | frontend | `LoginPage` | frontend component |
| access-control: API закрыт сессией по умолчанию | все сценарии | backend | `GET /api/me`, `GET /api/health` | backend integration |
| access-control: Текущий пользователь | все сценарии | contracts | `currentUserResponseSchema.safeParse` | контракты |
| access-control: Текущий пользователь | все сценарии | backend | `GET /api/me` | backend integration |
| access-control: Проверка источника небезопасных запросов | все сценарии, кроме «Вход с чужого сайта отклоняется» | backend | `POST` к тестовому контроллеру, подключённому в тестовом модуле | backend integration |
| access-control: Проверка источника небезопасных запросов | Вход с чужого сайта отклоняется | backend | `POST /api/auth/sign-in/email` с чужим `Origin` | backend integration |
| access-control: Доступ к страницам по сессии | Внешний адрес возврата игнорируется | frontend | `safeRedirectPath` | frontend component (unit-тест функции) |
| access-control: Доступ к страницам по сессии | все сценарии | frontend | `createRoutes` через `renderWithProviders` с MSW для `/api/me` | frontend component |
| access-control: Доступ к страницам по сессии | Гость на защищённой странице, Возврат на исходный адрес после входа | e2e | открытие `/onboarding` гостем, вход, возврат | e2e |
| access-control: Заглушка онбординга | все сценарии | frontend | `OnboardingPage` | frontend component |
| access-control: Заглушка онбординга | Следующий пользователь не видит данных предыдущего | e2e | выход Анны и вход Бориса в одной вкладке | e2e |
