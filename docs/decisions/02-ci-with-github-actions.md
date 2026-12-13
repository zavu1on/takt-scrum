---
id: 02
title: CI на GitHub Actions
status: accepted
date: 2026-12-04
deciders: [mikhail]
tags: [infra, testing]
supersedes: []
superseded_by: null
---

# 02. CI на GitHub Actions

## Контекст

Когда принимался [ADR 00](00-repository-structure-and-tech-stack.md), CI-раннеров не было (NFR-DEV-02), и качество держалось на ручном `pnpm check` и pre-commit-хуке. Репозиторий на GitHub публичный, а для публичных репозиториев стандартные раннеры GitHub Actions бесплатны и не ограничены по минутам. Pre-commit-хук проверяет только формат и линтер, поэтому коммит с упавшими тестами или ошибкой типов попадает в `main` незамеченным.

## Решение

Используем GitHub Actions. Workflow лежит в `.github/workflows/ci.yml` и запускается при push в `main`, при pull request в `main` и вручную (`workflow_dispatch`).

Workflow состоит из двух параллельных джоб на `ubuntu-latest`:

| Джоба | Что делает | Аналог локально |
| --- | --- | --- |
| `check` | `format:check`, `lint`, `typecheck`, `test`. Integration-тесты бэкенда поднимают PostgreSQL через Testcontainers | `pnpm check` |
| `e2e` | `pnpm infra:up`, `prisma migrate deploy`, установка Chromium, `pnpm test:e2e` | `pnpm infra:up && pnpm test:e2e` |

Правила, которые из этого следуют:

- Версии Node.js и pnpm берутся из `.nvmrc` и `packageManager`, поэтому CI и локальная машина не расходятся. Store pnpm кешируется по хешу `pnpm-lock.yaml`.
- E2E-джоба поднимает инфраструктуру тем же `docker-compose.development.yaml`, что и разработчик. Файла `.env.development` в git нет, поэтому `DATABASE_URL` задаётся в workflow.
- Отчёт Playwright и трейсы загружаются как артефакт и хранятся 14 дней.
- Новый push в тот же pull request отменяет предыдущий запуск. Запуски на `main` не отменяются, чтобы у каждого коммита был свой результат.
- Workflow получает токен только на чтение (`permissions: contents: read`).
- Dependabot раз в месяц предлагает обновления версий actions. Зависимости npm он не трогает.

## Рассмотренные альтернативы

### Одна джоба, которая запускает `pnpm check` и e2e подряд

Так проще, но e2e ждёт окончания остальных проверок, а падение линтера скрывает результат тестов. Две джобы работают параллельно и показывают результат каждой части отдельно ценой второй установки зависимостей (около минуты).

### Service containers GitHub Actions вместо docker compose

Это штатный способ поднять PostgreSQL в GitHub Actions, но тогда конфигурация инфраструктуры дублируется в двух местах и может разойтись с локальной. Docker Compose уже установлен на раннерах.

### Кеширование браузеров Playwright

[Документация Playwright](https://playwright.dev/docs/ci#caching-browsers) не рекомендует его, потому что восстановление кеша занимает примерно столько же времени, сколько скачивание.

## Последствия

**Положительные:**

- Каждый коммит в `main` проходит полный набор проверок, включая integration- и e2e-тесты, которые локально легко пропустить.
- Результат виден в интерфейсе GitHub у коммита и у pull request.

**Отрицательные и риски:**

- Push прямо в `main` CI не блокирует, а только сообщает о падении после факта. Чтобы CI не пропускал сломанный код в `main`, нужны pull request и правило защиты ветки.
- E2E-тесты в CI используют `retries: 2`, поэтому нестабильный тест может пройти со второй попытки. Playwright помечает такие тесты как `flaky` в отчёте.
- Actions закреплены на major-теге (`@v7`), а не на SHA коммита. Это удобнее для обновлений, но владелец action может переместить тег.

**Что нужно сделать или отслеживать:**

- По желанию включить в настройках репозитория ruleset для `main` с обязательными проверками `check` и `e2e`.
- Когда в e2e появятся письма, использовать Mailpit, который уже поднимается в e2e-джобе.

## Ссылки

- [ADR 00](00-repository-structure-and-tech-stack.md), раздел «Контекст» и последствия «Без CI».
- [Playwright: Continuous Integration](https://playwright.dev/docs/ci)
- [actions/setup-node](https://github.com/actions/setup-node), [pnpm/action-setup](https://github.com/pnpm/action-setup)
- [GitHub Actions: billing](https://docs.github.com/en/billing/managing-billing-for-your-products/managing-billing-for-github-actions/about-billing-for-github-actions)
