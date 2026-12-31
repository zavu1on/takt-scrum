# Takt

Takt — инструмент для управления Scrum-проектами. Продукт описан в [takt-prd.md](./takt-prd.md).
Архитектурные решения записаны в [docs/decisions](./docs/decisions/README.md).

## Структура репозитория

| Пакет             | Путь                 | Назначение                                                  |
| ----------------- | -------------------- | ----------------------------------------------------------- |
| `@takt/contracts` | `packages/contracts` | Zod-схемы, типы и enum'ы, общие для backend и frontend      |
| `@takt/backend`   | `apps/backend`       | NestJS 12, PostgreSQL, Prisma, Swagger                      |
| `@takt/frontend`  | `apps/frontend`      | React, Vite, React Router, TanStack Query, Tailwind, shadcn |
| `@takt/e2e`       | `e2e`                | Сквозные тесты на Playwright                                |

## Требования

- nvm и Node.js 26: `nvm install` и `nvm use` берут версию из `.nvmrc`
- pnpm 12 (`npm i -g pnpm@12`)
- Docker

## Быстрый старт

Склонируйте репозиторий, перейдите в его папку и выполните:

```bash
nvm use
pnpm install
cp apps/backend/.env.example apps/backend/.env.development
pnpm infra:up
pnpm --filter @takt/backend db:migrate
pnpm seed:demo
```

Затем запустите в двух терминалах `pnpm dev:backend` и `pnpm dev:frontend` и откройте http://localhost:3000.

## Демо-доступ

Команда `pnpm seed:demo` загружает в локальную базу организацию «Takt Demo» с тремя проектами, историей спринтов и пятью пользователями. Запущенный бэкенд ей не нужен, а писем она не отправляет.

Пароль у всех: `takt-demo`.

| Email                    | Имя           | Роль в организации | Роль в проектах       |
| ------------------------ | ------------- | ------------------ | --------------------- |
| `oleg@demo.takt.local`   | Олег Громов   | Owner              | Lead                  |
| `anya@demo.takt.local`   | Аня Лебедева  | Admin              | Member, Scrum Master  |
| `dmitry@demo.takt.local` | Дмитрий Орлов | Member             | Member, Product Owner |
| `ilya@demo.takt.local`   | Илья Соколов  | Member             | Member, Developer     |
| `mark@demo.takt.local`   | Марк Зимин    | Member             | Member, Developer     |

Что нужно знать о демо:

- Пароль публичный и годится только для локальной базы. Команда работает, только когда `NODE_ENV` равен `development`, а база находится на `localhost`.
- Повторный запуск без вопросов пересоздаёт «Takt Demo», и все изменения внутри этой организации пропадают. Другие организации и аккаунты команда не трогает.
- История отсчитывается от дня запуска, поэтому зоны Пульса гарантированы в день загрузки. Позже они изменятся, и тогда запустите команду ещё раз.
- В выходной чек-ин недоступен, потому что чек-ины принимаются только в рабочие дни организации (с понедельника по пятницу).
- `pnpm test:e2e` тоже запускает эту команду и пересоздаёт демо-организацию.

### Маршрут по продукту

Войдите как `oleg@demo.takt.local`.

1. **Главная.** Здесь видны «Мои задачи» и карточки трёх активных спринтов с Пульсом.
2. **SHOP, вкладка «Спринт».** Здоровый спринт в зоне «Ровный ритм».
3. **MOB, вкладка «Спринт».** Зона «Сбивка», и первой причиной стоят блокеры и застой. Там же есть дайджест команды. В день загрузки сегодняшних чек-инов ещё нет, поэтому в нём виден тренд «Уверенность по дням», а отчёты участников появятся после сегодняшних чек-инов. В выходной вместо сегодняшней части дайджест пишет «Сегодня нерабочий день».
4. **WEB, вкладка «Спринт».** Зона «Сбивка» из-за задач, добавленных после старта.
5. **Чек-ин.** Нажмите «Чек-ин» на странице активного спринта или на его карточке на главной и отправьте отчёт за сегодня.
6. **SHOP, вкладка «Отчёты».** Посмотрите Burndown завершённого спринта, затем вкладки «Velocity» и «Спринты».
7. **Ретро.** На вкладке «Спринты» откройте завершённый спринт и нажмите «Открыть ретро»: над доской стоит Sprint Replay с кардиограммой и блокировками.

## Адреса

| Сервис     | Адрес                          |
| ---------- | ------------------------------ |
| Приложение | http://localhost:3000          |
| API        | http://localhost:5000/api      |
| Swagger UI | http://localhost:5000/api/docs |
| Mailpit UI | http://localhost:8025          |
| PostgreSQL | `localhost:5440`               |
| RustFS S3  | http://localhost:9000          |
| RustFS UI  | http://localhost:9001          |

## Команды

| Команда                             | Описание                                                     |
| ----------------------------------- | ------------------------------------------------------------ |
| `pnpm check`                        | Проверка формата, линтер, typecheck и unit/integration-тесты |
| `pnpm test`                         | Unit- и integration-тесты всех пакетов, кроме e2e            |
| `pnpm test:backend`                 | Unit- и integration-тесты бэкенда                            |
| `pnpm test:frontend`                | Тесты фронтенда                                              |
| `pnpm test:contracts`               | Тесты Zod-схем контрактов                                    |
| `pnpm test:e2e`                     | Сквозные тесты Playwright                                    |
| `pnpm lighthouse`                   | Замер скорости страниц на производственной сборке            |
| `pnpm lint` / `pnpm lint:fix`       | Линтер (oxlint)                                              |
| `pnpm format` / `pnpm format:check` | Форматирование (oxfmt)                                       |
| `pnpm typecheck` / `pnpm build`     | Проверка типов и сборка всех пакетов                         |
| `pnpm infra:up` / `infra:down`      | Запуск и остановка PostgreSQL, Mailpit и RustFS              |
| `pnpm seed:demo`                    | Загрузка демо-организации в локальную базу                   |
| `pnpm infra:logs`                   | Логи инфраструктуры                                          |
| `pnpm dev:backend` / `dev:frontend` | Запуск backend и frontend в режиме разработки                |
| `pnpm dev:contracts`                | Пересборка `@takt/contracts` при изменениях                  |

Pre-commit-хук (lefthook) проверяет формат и линтер для staged-файлов. Остальные проверки запускаются локально командой `pnpm check`, а при push и pull request в `main` их повторяет CI на GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml), [ADR 02](docs/decisions/02-ci-with-github-actions.md)). CI дополнительно гоняет e2e-тесты.

## Тесты

| Уровень     | Где лежит                                                                | Что нужно                                        |
| ----------- | ------------------------------------------------------------------------ | ------------------------------------------------ |
| Unit        | `apps/backend` (проект `unit`), `apps/frontend`, `packages/contracts`    | Ничего дополнительного                           |
| Integration | `apps/backend/src/**/*.int-spec.ts` рядом с кодом (проект `integration`) | Docker: Testcontainers поднимает свой PostgreSQL |
| E2E         | `e2e/tests`                                                              | Docker и `pnpm infra:up`, браузер Chromium       |

Браузер для e2e ставится командой `pnpm --filter @takt/e2e exec playwright install chromium`. Playwright сам запускает backend и frontend, а уже запущенные серверы использует повторно.

## Замер скорости

`pnpm lighthouse` собирает приложение, загружает демо, поднимает собранные backend и frontend и измеряет Lighthouse в desktop-режиме страницы `/login`, главную «Takt Demo», а также бэклог, доску и активный спринт `SHOP`. Нужны `pnpm infra:up` и браузер Chromium.

**Команда пересоздаёт демо-организацию**, поэтому все изменения внутри «Takt Demo» пропадают. Перед запуском остановите `pnpm dev:backend` и `pnpm dev:frontend`: если порт 3000 или 5000 занят, команда отказывается измерять.

Каждая страница измеряется три раза, и по медианам команда печатает таблицу. Она завершается с ошибкой, если не выполнен хотя бы один порог:

- Performance не меньше 90 и Accessibility не меньше 95;
- CLS не больше 0,1;
- LCP главной не больше 2,5 с.

Заодно команда проверяет, что `/login` не загружает код доски и редактора текста. В `pnpm test:e2e` и в CI замер не входит. Результат Performance зависит от нагрузки машины.
