---
id: 00
title: Структура репозитория и технический стек
status: accepted
date: 2026-12-03
deciders: [mikhail]
tags: [repo, backend, frontend, infra, testing, auth]
supersedes: []
superseded_by: null
---

# 00. Структура репозитория и технический стек

## Контекст

Takt — pet-проект scrum-платформы (см. [PRD](../../takt-prd.md)). Условия, которые определяют выбор:

- Один full-stack разработчик (PRD, Q2), поэтому инфраструктура должна быть простой и не требовать сопровождения.
- Стек зафиксирован автором: TypeScript на обеих сторонах, React + React Router на фронтенде и NestJS на бэкенде (PRD, Q1).
- Только локальный запуск, без хостинга и деплоя (NFR-ENV-01). Репозиторий на GitHub публичный. Когда принималось это решение, CI-раннеров не было и проверки запускались локально (NFR-DEV-02). CI добавлен в [ADR 02](02-ci-with-github-actions.md).
- Цель — портфолио-качество: чистая архитектура, тесты, запуск по README (PRD, G5).
- Бэкенд и фронтенд обмениваются данными по HTTP, и их форматы должны совпадать без ручной синхронизации.
- Нужна аутентификация двумя способами: по email и паролю и через одного внешнего OAuth-провайдера, который ещё не выбран (AUTH-01…09). Пароли хешируются argon2id, токены хранятся только хешами, сессии живут в cookie с защитой от CSRF, идентификаторы генерируются как UUID v7 (NFR-SEC-04/05/07/08). Организации, членства и приглашения спроектированы в PRD как собственная модель (раздел 8).

## Решение

### Структура репозитория

Монорепозиторий на **pnpm workspaces**:

```
takt-scrum/
├── apps/
│   ├── backend/          # @takt/backend — NestJS API
│   └── frontend/         # @takt/frontend — React SPA
├── packages/
│   └── contracts/        # @takt/contracts — Zod-схемы API
├── e2e/                  # @takt/e2e — сквозные тесты Playwright
├── docs/decisions/       # ADR
├── openspec/             # спецификации и изменения OpenSpec
├── docker-compose.development.yaml
├── pnpm-workspace.yaml   # пакеты, catalog версий, allowBuilds
├── tsconfig.base.json    # общие строгие настройки TypeScript
└── takt-prd.md
```

Правила зависимостей между пакетами:

1. `apps/*` и `e2e` зависят от `@takt/contracts` через `workspace:*`. Приложения не импортируют код друг друга.
2. `@takt/contracts` зависит только от `zod` и не знает о NestJS, React или Prisma.
3. Контракты содержат Zod-схемы, выведенные из них типы и общие enum'ы. Маршруты API (метод и путь) описываются в контроллерах NestJS, а не в контрактах.
4. Схемы контрактов не выводятся из схемы БД, чтобы формат API не был жёстко связан с таблицами.
5. Контракты собираются `tsc` в `dist` (ESM). После `pnpm install` их собирает `postinstall`, а при правке контрактов `pnpm dev:contracts` пересобирает их в watch-режиме.
6. Общие версии зависимостей (`typescript`, `zod`, `vitest`, `@types/node`) задаются в `catalog` в `pnpm-workspace.yaml`, а пакеты ссылаются на них через `catalog:`.

Все пакеты используют ESM (`"type": "module"`) и строгий TypeScript (`strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`).

### Технический стек

Версии указаны на дату принятия решения.

| Область | Решение |
| --- | --- |
| Рантайм | Node.js 26 (закреплён в `.nvmrc`), pnpm 12 (поле `packageManager`) |
| Язык | TypeScript 6 |
| Контракты | Zod 4 |
| Бэкенд | NestJS 12 (HTTP, Express), Prisma 7.10 + `@prisma/adapter-pg`, PostgreSQL 16 |
| Бэкенд: валидация | Standard Schema из NestJS 12: Zod-схемы передаются в `@Body({ schema })` и проверяются глобальным `StandardSchemaValidationPipe` |
| Бэкенд: API-доки | Swagger UI на `/api/docs`, OpenAPI строится из тех же Zod-схем |
| Бэкенд: платформа | `@nestjs/config` (env проверяется Zod-схемой), `nestjs-pino` (логи с `request_id`), `helmet`, `@nestjs/throttler`, `@nestjs/terminus` |
| Аутентификация | Better Auth 1.7.29 только для идентификации (см. раздел «Аутентификация» ниже), сессии в PostgreSQL, argon2id через `@node-rs/argon2` |
| Фронтенд | React 19, Vite 8, React Router 8 в data mode без SSR, TanStack Query, Fetch API, React Hook Form + Zod, React Context |
| Фронтенд: UI | Tailwind CSS 4, shadcn/ui (Radix), иконки Lucide |
| Тесты | Vitest (unit и integration), supertest + Testcontainers (integration-тесты бэкенда), Testing Library + MSW (фронтенд), Playwright (e2e) |
| Качество кода | oxlint, oxfmt, lefthook (pre-commit: формат и линтер по staged-файлам) |
| Окружение | Docker Compose: PostgreSQL 16 и Mailpit. Приложения запускаются нативно отдельными командами |

### Аутентификация

Better Auth отвечает только за идентификацию: регистрацию и вход по email и паролю, вход через OAuth, сессии, подтверждение email, сброс и смену пароля и email. Организации, членства, приглашения и роли реализуются собственными модулями NestJS, а плагин `organization` не используется.

Правила:

1. Таблицы `user`, `session`, `account` и `verification` описываются в `schema.prisma` вместе с остальными моделями, и миграции для них создаёт Prisma. Пароль хранится в `account` (провайдер `credential`), а не в `user`. Поля профиля (часовой пояс, язык, тема и другие) задаются через `user.additionalFields`. Модели, сгенерированные CLI Better Auth, перед коммитом проверяются вручную.
2. Better Auth подключается к NestJS вручную, без пакета-обёртки:
   - экземпляр `auth` создаётся фабрикой `createAuth(deps)` внутри Nest-провайдера, поэтому колбэки отправки писем и хуки получают сервисы через DI;
   - приложение создаётся с `bodyParser: false`, обработчик `toNodeHandler(auth)` монтируется на `/api/auth/*splat` до JSON-парсера, а `express.json()` подключается для остальных маршрутов;
   - собственный глобальный guard получает сессию через `auth.api.getSession({ headers })`, публичные маршруты помечаются декоратором, а проверку членства в организации (NFR-SEC-01) выполняет следующий guard;
   - исключения `APIError` из серверных вызовов `auth.api.*` переводятся в общий формат ошибок API фильтром, а ответы маршрутов `/api/auth/*` фронтенд нормализует по полю `code`.
3. Обязательные настройки:

   | Настройка | Значение | Зачем |
   | --- | --- | --- |
   | `emailAndPassword.password.hash` / `verify` | argon2id (`@node-rs/argon2`) | NFR-SEC-04. По умолчанию Better Auth использует scrypt |
   | `verification.storeIdentifier` | `"hashed"` | NFR-SEC-04. По умолчанию токены подтверждения email и сброса пароля хранятся в открытом виде |
   | `advanced.database.generateId` | функция, возвращающая UUID v7 | NFR-SEC-08. Встроенного генератора UUID v7 в релизе нет |
   | `session.expiresIn` | 30 дней | AUTH-02. При входе с `rememberMe: false` cookie становится сессионной |
   | `emailAndPassword.revokeSessionsOnPasswordReset` | `true` | После сброса пароля чужие сессии завершаются |
   | `session.cookieCache`, `secondaryStorage` | не используются | С ними отозванная сессия остаётся валидной до истечения кэша |
   | `rateLimit.enabled` | `true` | В development встроенный лимитер по умолчанию выключен |
   | `disableImplicitSignUp` у OAuth-провайдера | `true` | OAuth-вход создаёт пользователя только при явной регистрации, что согласуется с регистрацией по приглашению |
   | `account.accountLinking.trustedProviders` | не задаётся | Аккаунты связываются только по email, который подтвердил провайдер |
   | `account.accountLinking.requireLocalEmailVerified` | `true`, задаётся явно | Аккаунт в Takt связывается с GitHub автоматически, только если email подтверждён и провайдером, и в Takt. Опция не описана в документации, поэтому её значение записано в конфигурации и покрыто тестом |
   | `account.accountLinking.allowDifferentEmails` | `true` | Пользователь может явно привязать GitHub с другим email. На автоматическое связывание опция не влияет |
   | `account.encryptOAuthTokens` | `true` | Токены GitHub хранятся в `account` в зашифрованном виде |
   | `BETTER_AUTH_URL` | `http://localhost:3000` | Браузер работает с одним origin через прокси Vite, callback OAuth регистрируется на `/api/auth/callback/<id>` |
   | `BETTER_AUTH_SECRET` | из `.env.*` | Проверяется Zod-схемой env вместе с остальными переменными |

4. Подключаются только плагины `haveIBeenPwned` (AUTH-01), `testUtils` (только в конфигурации тестов) и `genericOAuth`, если выбранный провайдер не входит во встроенные.
5. Лимит AUTH-09 (5 попыток за 15 минут на IP+email) реализуется собственным счётчиком в `hooks.before` для `/sign-in/email`, `/request-password-reset` и `/send-verification-email`, потому что встроенный лимитер считает попытки только по IP и пути. Счётчик входа и счётчик восстановления раздельные, поэтому запросы писем не блокируют вход.
6. Удаление аккаунта (AUTH-08) реализуется собственным эндпоинтом. Встроенный `deleteUser` удаляет пользователя физически, а PRD требует soft delete. Эндпоинт ставит `deleted_at` и отзывает сессии, а хук `databaseHooks.session.create.before` не даёт удалённому пользователю войти.
7. Фронтенд использует `createAuthClient` из `better-auth/react`, а защищённые маршруты проверяют сессию в loader'ах React Router. Описание дополнительных полей пользователя для `inferAdditionalFields` лежит в `@takt/contracts`, поэтому фронтенд не импортирует код бэкенда. Соответствие этого описания Zod-схеме пользователя проверяется тестом.
8. Для AUTH-05 выбран провайдер GitHub. Он входит во встроенные провайдеры Better Auth, поэтому плагин `genericOAuth` не нужен. Провайдер включается переменными окружения с ключами GitHub и работает без изменения схемы БД. Если ключи не заданы, вход через GitHub выключен.
9. Redis не используется (PRD Q12). Сессии хранятся в PostgreSQL, а подключение Redis через `secondaryStorage` потребует отдельного ADR.

### Соглашения окружения

| Что | Значение |
| --- | --- |
| Порты | фронтенд `3000`, бэкенд `5000`, PostgreSQL `5440`, Mailpit `1025`/`8025` |
| Доступ фронтенда к API | Vite проксирует `/api` на бэкенд, поэтому CORS не нужен |
| Переменные окружения | бэкенд читает `.env.${NODE_ENV}`, по умолчанию `.env.development`; шаблон `.env.example` |
| Расположение тестов | unit `*.spec.ts` / `*.test.ts(x)` и integration `*.int-spec.ts` лежат рядом с кодом; e2e в `e2e/tests` |
| Полная проверка | `pnpm check`: формат, линтер, типы, unit- и integration-тесты |

## Рассмотренные альтернативы

### Отдельные репозитории для бэкенда и фронтенда

Общие контракты пришлось бы публиковать как npm-пакет и синхронизировать версии. Для одного разработчика это лишняя работа без выгоды.

### npm или Yarn workspaces вместо pnpm

npm не изолирует зависимости пакетов (фантомные зависимости) и не поддерживает catalog. Yarn Berry по возможностям близок к pnpm, но его режим Plug'n'Play чаще конфликтует с инструментами.

### Turborepo или Nx поверх pnpm

Кэширование сборок и граф задач при четырёх пакетах не окупают дополнительный слой конфигурации. Возможностей `pnpm -r` и `--filter` достаточно. Подключить их позже можно без смены структуры.

### Контракт эндпоинтов целиком (ts-rest, oRPC) вместо одних схем

Дал бы сквозную типизацию клиента, но конфликтует с моделью контроллеров NestJS и добавляет зависимость. Расхождение путей API между фронтендом и бэкендом ловят e2e-тесты.

### Контракты как сырые `.ts` без сборки

Node не снимает типы с файлов внутри `node_modules`, поэтому бэкенд упал бы в рантайме.

### ESLint + Prettier вместо oxlint + oxfmt

Более зрелая экосистема, но два инструмента и медленнее. Выбор сделан в пользу единой экосистемы oxc. oxfmt на момент решения находится в бете.

### Jest вместо Vitest

NestJS 12 для ESM-проектов сам предлагает Vitest. Один тестовый раннер на весь репозиторий проще.

### Playwright для HTTP-тестов API вместо supertest

Требует запущенного сервера и не даёт доступа к DI-контейнеру Nest. supertest поднимает приложение прямо в процессе теста и позволяет подменять провайдеры.

### Drizzle вместо Prisma

Drizzle описывает схему на TypeScript и оставляет SQL прозрачным. Автор выбрал Prisma, у которой зрелые миграции и удобный DX, ценой меньшей прозрачности SQL.

### Собственная аутентификация на `@oslojs/*` и `arctic`

Даёт полный контроль над моделью данных и сильный учебный эффект. Объём работы при этом в несколько раз больше, а все ошибки безопасности (перебор, тайминг-атаки, CSRF, связывание аккаунтов) ложатся на автора без внешнего аудита.

### Passport и `express-session`

Это канонический путь для NestJS, но Passport покрывает только проверку учётных данных. Подтверждение email, сброс пароля, «Запомнить меня» и защиту от CSRF всё равно пришлось бы писать вручную.

### Auth.js (`@auth/express`)

Проект перешёл под управление команды Better Auth и получает только исправления безопасности, а Express-адаптер почти не используется.

### Self-hosted провайдер идентификации (Keycloak, Zitadel, Ory, SuperTokens)

Он добавляет контейнеры и отдельные страницы входа, которые сложно стилизовать и локализовать. Для локального проекта одного разработчика это избыточно.

### Плагин `organization` из Better Auth

Плагин использует id приглашения как токен и хранит его в открытом виде, что противоречит NFR-SEC-04. Он не знает о проектных ролях и диктует схему таблиц, на которые ссылается остальная доменная модель.

### Пакет `@thallesp/nestjs-better-auth`

Пакет даёт готовые guard и декораторы, но у него один мейнтейнер и открытые ошибки guard'а ([#159](https://github.com/ThallesP/nestjs-better-auth/issues/159), [#193](https://github.com/ThallesP/nestjs-better-auth/issues/193)). Собственный guard нужен в любом случае ради проверки членства, а ручное подключение занимает около сотни строк.

## Последствия

**Положительные:**

- Бэкенд и фронтенд используют одни и те же Zod-схемы, и рассинхрон формата API ловится на этапе компиляции.
- Одна команда `pnpm install` ставит всё, один `pnpm-lock.yaml` фиксирует дерево зависимостей.
- Тестовая пирамида покрыта на всех уровнях с первого коммита.
- Требования AUTH-01…07 закрываются настройкой Better Auth, а провайдера OAuth можно выбрать позже без изменения схемы БД.
- Доменная модель организаций и приглашений не зависит от библиотеки аутентификации.

**Отрицательные и риски:**

- У `@takt/contracts` есть шаг сборки: при правке контрактов нужно держать запущенным `pnpm dev:contracts` или пересобирать вручную.
- Integration- и e2e-тесты требуют запущенного Docker.
- Без CI качество держится на дисциплине: pre-commit-хук проверяет только формат и линтер, а `pnpm check` нужно запускать вручную.
- Better Auth выпускает релизы каждые несколько дней, и за 2026 год по нему опубликовано больше 20 advisories. Часть из них затрагивала ядро: OAuth, отзыв сессий и смену email.
- Эндпоинты `/api/auth/*` не попадают в Swagger UI и отдают ошибки в собственном формате.
- Описание дополнительных полей пользователя для Better Auth и Zod-схема пользователя в контрактах синхронизируются вручную, расхождение ловит тест.

**Ограничения, которые нужно соблюдать:**

- **TypeScript закреплён на 6.x.** В TypeScript 7 нет программного API компилятора, на котором работают Nest CLI и генерация метаданных декораторов. Вернуться к вопросу, когда выйдет TypeScript 7.1.
- **Prisma закреплена на 7.10.1.** Тег `latest` в npm указывает на релиз-кандидат 8.0.
- **Правило `typescript/consistent-type-imports` выключено для бэкенда.** `import type` для классов-провайдеров ломает DI в NestJS, потому что TypeScript вырезает такие импорты и метаданные теряют ссылку на класс.
- **Playwright проверяет готовность серверов через `[::1]`.** В текущем окружении WSL подключение к закрытому порту на `127.0.0.1` зависает, а не отклоняется. Если перед `pnpm test:e2e` фронтенд уже запущен вручную, второй экземпляр Vite упадёт на занятом порту.

- **Better Auth закреплён на точной версии 1.7.29.** Минорные версии меняют поведение, поэтому перед обновлением нужно читать release notes и [advisories](https://github.com/better-auth/better-auth/security/advisories).
- **Маршрут `/api/auth/*` монтируется до JSON-парсера.** Если тело запроса разберёт Express, Better Auth получит пустой поток и не обработает запрос.
- **`session.cookieCache` и `secondaryStorage` не включаются без отдельного ADR.** С ними отозванная сессия остаётся валидной до истечения кэша.
- **Сочетание `storeIdentifier: "hashed"` с OAuth покрывается integration-тестом.** Раньше хеширование идентификаторов ломало проверку OAuth state ([#8727](https://github.com/better-auth/better-auth/issues/8727)).

**Открытые вопросы (решаются отдельными ADR):**

- Библиотека i18n (NFR-I18N-01).
- Перенос дизайн-токенов из раздела 15 PRD в тему shadcn/ui.

## Ссылки

- [PRD, раздел 16.5 «Технический стек»](../../takt-prd.md)
- [pnpm workspaces](https://pnpm.io/workspaces), [pnpm catalogs](https://pnpm.io/catalogs)
- [NestJS 12 release notes](https://github.com/nestjs/nest/releases/tag/v12.0.0)
- [React Router: Picking a Mode](https://reactrouter.com/start/modes)
- Better Auth: [email и пароль](https://www.better-auth.com/docs/authentication/email-password), [параметры](https://www.better-auth.com/docs/reference/options), [безопасность](https://www.better-auth.com/docs/reference/security), [адаптер Prisma](https://www.better-auth.com/docs/adapters/prisma), [OAuth](https://www.better-auth.com/docs/concepts/oauth), [rate limit](https://www.better-auth.com/docs/concepts/rate-limit), [Express](https://www.better-auth.com/docs/integrations/express)
