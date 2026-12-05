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

```bash
nvm use
pnpm install
cp apps/backend/.env.example apps/backend/.env.development
pnpm infra:up
pnpm --filter @takt/backend db:migrate
```

Затем запустите в двух терминалах `pnpm dev:backend` и `pnpm dev:frontend`.

## Адреса

| Сервис     | Адрес                          |
| ---------- | ------------------------------ |
| Приложение | http://localhost:3000          |
| API        | http://localhost:5000/api      |
| Swagger UI | http://localhost:5000/api/docs |
| Mailpit UI | http://localhost:8025          |
| PostgreSQL | `localhost:5440`               |

## Команды

| Команда                             | Описание                                                     |
| ----------------------------------- | ------------------------------------------------------------ |
| `pnpm check`                        | Проверка формата, линтер, typecheck и unit/integration-тесты |
| `pnpm test`                         | Unit- и integration-тесты всех пакетов, кроме e2e            |
| `pnpm test:backend`                 | Unit- и integration-тесты бэкенда                            |
| `pnpm test:frontend`                | Тесты фронтенда                                              |
| `pnpm test:contracts`               | Тесты Zod-схем контрактов                                    |
| `pnpm test:e2e`                     | Сквозные тесты Playwright                                    |
| `pnpm lint` / `pnpm lint:fix`       | Линтер (oxlint)                                              |
| `pnpm format` / `pnpm format:check` | Форматирование (oxfmt)                                       |
| `pnpm typecheck` / `pnpm build`     | Проверка типов и сборка всех пакетов                         |
| `pnpm infra:up` / `infra:down`      | Запуск и остановка PostgreSQL и Mailpit                      |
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
