---
id: 01
title: AI-SDLC на OpenSpec и Claude Code
status: accepted
date: 2026-12-03
deciders: [mikhail]
tags: [ai, process, repo, testing]
supersedes: []
superseded_by: null
---

# 01. AI-SDLC на OpenSpec и Claude Code

## Контекст

Takt разрабатывает один человек, а код пишут AI-агенты (см. [ADR 00](00-repository-structure-and-tech-stack.md)). Чтобы результат был предсказуемым, нужны три вещи:

- **Единая спецификация.** Монорепозиторий выбран в том числе для того, чтобы фронтенд и бэкенд описывались одной спецификацией. Спецификацию и изменения ведёт [OpenSpec](https://github.com/Fission-AI/OpenSpec) (схема `spec-driven`).
- **Правила по рабочим областям.** У `contracts`, `backend`, `frontend` и `e2e` разные стеки и соглашения. Агент, который правит бэкенд, не должен тратить контекст на правила React, и наоборот.
- **Дешёвое исполнение с контролем качества.** Фаза apply должна выполняться более дешёвыми моделями, а качество должно держаться на TDD и автоматической проверке тестами, а не на доверии к отчёту агента.

Решение опирается на то, как Claude Code и OpenSpec работают на дату ADR. Эти факты определяют раскладку файлов:

| Механизм | Поведение при запуске Claude Code из корня репозитория |
| --- | --- |
| Корневой `CLAUDE.md` | Загружается при старте |
| `<workspace>/CLAUDE.md` | Загружается лениво, когда агент читает или правит файл в этом поддереве |
| `<workspace>/.claude/skills/` | Загружаются лениво. До первого обращения к файлам workspace скилл нельзя вызвать по имени |
| `<workspace>/.claude/agents/` | **Не обнаруживаются.** Агенты ищутся только от рабочей директории вверх |
| `<workspace>/.claude/settings.json` | **Не читается.** Hooks, permissions и плагины берутся только из settings рабочей директории |
| Субагент | Получает иерархию CLAUDE.md основной сессии; поля `model`, `effort`, `skills`, `hooks` задаются в его frontmatter |
| `Stop`-хук в frontmatter субагента | Превращается в `SubagentStop`; exit code 2 не даёт субагенту завершиться |
| `openspec/config.yaml` → `context` | Попадает во все артефакты и в apply |
| `openspec/config.yaml` → `rules.<artifact>` | Действует только при генерации этого артефакта |
| `openspec/config.yaml` → `operations.apply.guidance` | Попадает в apply как необязательный совет |
| Профиль OpenSpec | Определяет только набор устанавливаемых workflow, но не их поведение. Хранится только в глобальной конфигурации |
| Сгенерированные `openspec-*` скиллы | Перезаписываются командой `openspec update` |

## Решение

### 1. Раскладка файлов

Используем гибридную раскладку. Корень хранит всё, что Claude Code читает только из рабочей директории (агенты, settings, хуки), а также общие скиллы. Каждый workspace хранит свои правила кода и стековые скиллы.

```
takt-scrum/
├── CLAUDE.md                         # роутер: о проекте, карта workspaces, общие команды, ссылки на ADR и OpenSpec
├── .claude/
│   ├── settings.json                 # permissions для pnpm/openspec; плагинов нет
│   ├── agents/
│   │   ├── contracts-implementer.md  # исполнитель задач [contracts]
│   │   ├── backend-implementer.md    # исполнитель задач [backend]
│   │   ├── frontend-implementer.md   # исполнитель задач [frontend]
│   │   └── e2e-implementer.md        # исполнитель задач [e2e]
│   ├── hooks/
│   │   └── verify-workspace.sh       # проверка workspace для Stop-хука исполнителя: typecheck + тесты, exit 2 при провале
│   └── skills/
│       ├── openspec-*                # генерирует OpenSpec (симлинки на .agents/skills), руками не правим
│       ├── takt-apply/               # свой скилл: apply-сессия как оркестратор исполнителей
│       ├── tdd/                      # mattpocock/skills, без правок
│       └── vitest/                   # antfu/skills, без правок
├── openspec/
│   └── config.yaml                   # context, rules.design, rules.tasks, operations.apply.guidance
├── packages/contracts/
│   └── CLAUDE.md                     # правила Zod-схем, сборка dist, обратная совместимость контрактов
├── apps/backend/
│   ├── CLAUDE.md                     # соглашения NestJS + Zod (Standard Schema) + Prisma, unit/integration-тесты
│   └── .claude/skills/
│       ├── nestjs-best-practices/    # урезанный vendored-форк kadajett/agent-nestjs-skills
│       ├── prisma-client-api/        # prisma/skills, без правок
│       ├── prisma-cli/               # prisma/skills, без правок
│       ├── better-auth-best-practices/           # better-auth/skills, без правок
│       ├── email-and-password-best-practices/    # better-auth/skills, без правок
│       └── better-auth-security-best-practices/  # better-auth/skills, без правок
├── apps/frontend/
│   ├── CLAUDE.md                     # соглашения React SPA, TanStack Query, RHF + Zod, shadcn, тесты RTL + MSW
│   └── .claude/skills/
│       ├── shadcn/                   # shadcn-ui/ui, без правок
│       ├── composition-patterns/     # vercel-labs/agent-skills, без правок
│       └── react-best-practices/     # урезанный vendored-форк vercel-labs/agent-skills
└── e2e/
    ├── CLAUDE.md                     # соглашения Playwright: локаторы, данные, запуск серверов
    └── .claude/skills/
        └── playwright-best-practices/  # урезанный форк currents-dev (см. раздел 2)
```

Корневой `CLAUDE.md` остаётся коротким роутером. Правила кода в нём не пишутся, потому что каждый `<workspace>/CLAUDE.md` подгрузится сам, когда агент начнёт работать с файлами этого workspace.

### 2. Набор скиллов

Скиллы ставятся со scope `project`. Скиллы «без правок» ставятся через `npx skills add` и обновляются из апстрима. Урезанные форки копируются в репозиторий вручную (vendoring), и в их `SKILL.md` записываются ссылка на апстрим и commit, с которого сделан форк. Свои правки в скиллы «без правок» не вносятся, потому что обновление их перезапишет. Если поведение такого скилла нужно скорректировать, поправка пишется в `CLAUDE.md` соответствующего уровня.

| Скилл | Где | Способ | Что берём |
| --- | --- | --- | --- |
| `openspec-*` | корень | генерирует OpenSpec | Профиль `core` по умолчанию: `propose`, `explore`, `apply`, `update`, `sync`, `archive`. OpenSpec 2 ставит только скиллы, slash-команд `/opsx:*` нет, поэтому workflow вызываются по имени скилла |
| [`tdd`](https://github.com/mattpocock/skills/tree/main/skills/engineering/tdd) | корень | `npx skills add` | Целиком |
| [`vitest`](https://github.com/antfu/skills/tree/main/skills/vitest) | корень | `npx skills add` | Целиком. Лежит в корне, потому что Vitest используют `contracts`, `backend` и `frontend` |
| `takt-apply` | корень | свой | Оркестратор фазы apply (раздел 4) |
| [`prisma-client-api`, `prisma-cli`](https://github.com/prisma/skills) | `apps/backend` | `npx skills add --skill` | Только эти два скилла. Остальные описывают Prisma Postgres, Compute, MongoDB, Prisma 8 или первичную настройку и проекту не нужны |
| [`better-auth-best-practices`, `email-and-password-best-practices`, `better-auth-security-best-practices`](https://github.com/better-auth/skills) | `apps/backend` | `npx skills add --skill` | Только эти три скилла. В исполнителя не предзагружаются, потому что нужны только в задачах аутентификации, и вызываются по описанию. Их советы включить `cookieCache`, `secondaryStorage` и генерировать схему CLI поверх `schema.prisma` расходятся с ADR 00, поэтому поправки записываются в `apps/backend/CLAUDE.md`. Не берём `create-auth` (интерактивный scaffolding с вопросами к человеку, ориентирован на Next.js), `organization-best-practices` (плагин `organization` не используется) и `two-factor-authentication-best-practices` (2FA нет в PRD) |
| [`nestjs-best-practices`](https://github.com/Kadajett/agent-nestjs-skills) | `apps/backend` | vendored-форк | **Без правок:** `arch-avoid-circular-deps`, `arch-module-sharing`, `arch-single-responsibility`, `arch-use-events`, `di-avoid-service-locator`, `di-liskov-substitution`, `di-scope-awareness`, `di-use-interfaces-tokens`, `error-*`, `api-use-interceptors`, `api-versioning`, `security-use-guards`, `security-rate-limiting`, `devops-graceful-shutdown`, `devops-use-logging`, `perf-async-hooks`, `perf-lazy-loading`, `perf-use-caching`. **С правкой Jest → Vitest и TypeORM → Prisma:** `arch-feature-modules`, `di-interface-segregation`, `di-prefer-constructor-injection`, `devops-use-config-module`, `micro-use-health-checks`, `test-use-testing-module`, `test-mock-external-services`, `test-e2e-supertest`. **Удаляем:** `api-use-pipes`, `api-use-dto-serialization`, `security-validate-all-input`, `security-sanitize-output` (валидация через class-validator вместо Zod), `arch-use-repository-pattern`, `db-*`, `perf-optimize-database` (TypeORM, работу с БД покрывают скиллы Prisma), `security-auth-jwt` (аутентификация построена на cookie-сессиях Better Auth, а не на JWT, см. ADR 00), `micro-use-patterns`, `micro-use-queues` (микросервисов нет, очередь не выбрана) |
| [`shadcn`](https://github.com/shadcn-ui/ui/tree/main/skills/shadcn) | `apps/frontend` | `npx skills add` | Целиком |
| [`composition-patterns`](https://github.com/vercel-labs/agent-skills/tree/main/skills/composition-patterns) | `apps/frontend` | `npx skills add` | Целиком |
| [`react-best-practices`](https://github.com/vercel-labs/agent-skills/tree/main/skills/react-best-practices) | `apps/frontend` | vendored-форк | **Берём:** `rerender-*`, `js-*`, `advanced-*`, `client-event-listeners`, `client-passive-event-listeners`, `client-localstorage-schema`, `async-cheap-condition-before-await`, `async-defer-await`, `async-dependencies`, `async-parallel`, `bundle-barrel-imports`, `bundle-conditional`, `bundle-defer-third-party`, `bundle-preload`, `rendering-*` кроме перечисленных ниже. **Удаляем:** `server-*` (RSC и серверный код), `client-swr-dedup` (SWR вместо TanStack Query), `async-api-routes`, `async-suspense-boundaries`, `bundle-dynamic-imports`, `bundle-analyzable-paths`, `rendering-hydration-*`, `rendering-resource-hints`, `rendering-script-defer-async` (Next.js, SSR и стриминг). Из описания скилла убираем Next.js |
| `playwright-best-practices` | `e2e` | vendored-форк | См. ниже |

После удаления правил в форках нужно поправить индекс в `SKILL.md` (и `AGENTS.md`, если он есть), чтобы в нём не осталось ссылок на удалённые файлы.

**`playwright-best-practices`** ([currents-dev](https://github.com/currents-dev/playwright-best-practices-skill)) состоит из индекса `SKILL.md` и 50 reference-файлов, которые подгружаются по требованию. В форк берём файлы, которые соответствуют локальному запуску на Chromium и фичам из PRD:

| Папка | Берём | Удаляем |
| --- | --- | --- |
| `core/` | `locators`, `assertions-waiting`, `fixtures-hooks`, `test-data`, `test-suite-structure`, `configuration`, `global-setup`, `projects-dependencies`, `annotations`, `test-tags` | `page-object-model` (вместо Page Object используем fixtures) |
| `architecture/` | все: `pom-vs-fixtures`, `when-to-mock`, `test-architecture` |  |
| `advanced/` | `authentication`, `authentication-flows` (подтверждение email, сброс пароля), `multi-user`, `multi-context` (роли и совместная работа), `network-advanced`, `clock-mocking` (даты спринтов) | `third-party`, `mobile-testing` |
| `testing-patterns/` | `drag-drop` (доска), `forms-validation`, `accessibility` (a11y-аудит в M6), `api-testing` (подготовка данных через API), `file-upload-download` (аватар) | `visual-regression`, `component-testing`, `electron`, `browser-extensions`, `canvas-webgl`, `graphql-testing`, `i18n`, `performance-testing`, `security-testing`, `file-operations` |
| `debugging/` | все: `debugging`, `flaky-tests`, `error-testing`, `console-errors` |  |
| `browser-apis/` |  | все; `websockets` вернуть, когда дойдёт до realtime |
| `frameworks/` |  | все |
| `infrastructure-ci-cd/` |  | все (CI в проекте нет) |

В `SKILL.md` этого форка дополнительно сокращаем `description` (сейчас он перечисляет Electron, расширения и CI и поэтому срабатывает слишком часто), убираем из дерева решений ветки фреймворков и CI и заменяем `npx playwright` на `pnpm --filter @takt/e2e exec playwright`.

Плагины в проект не ставятся.

### 3. Агенты-исполнители

В корневом `.claude/agents/` лежат четыре исполнителя, по одному на тег задачи. У всех одинаковая основа:

- `model: sonnet`, `effort: medium`;
- в `tools` нет `Agent`, поэтому исполнитель не порождает своих субагентов;
- `skills` предзагружает `tdd`, `vitest` (кроме e2e) и стековые скиллы своего workspace;
- `Stop`-хук вызывает `.claude/hooks/verify-workspace.sh <workspace>` и не даёт исполнителю завершиться, пока проверка не пройдёт;
- исполнитель сначала читает `CLAUDE.md` своего workspace и получает **одну группу задач** из `tasks.md` (батч). Задачи группы он реализует по очереди, проходя цикл red → green для каждой и не написав заранее тесты для всех задач сразу. `tasks.md` он не трогает, а в конце возвращает статус каждой задачи, список изменённых файлов и вывод тестов.

| Агент | Предзагруженные скиллы | Проверка в Stop-хуке |
| --- | --- | --- |
| `contracts-implementer` | `tdd`, `vitest` | `build` (бэкенд и фронтенд используют `dist`), `typecheck`, `test` |
| `backend-implementer` | `tdd`, `vitest`, `nestjs-best-practices`, `prisma-client-api`, `prisma-cli` | `typecheck`, `test:unit` |
| `frontend-implementer` | `tdd`, `vitest`, `shadcn`, `composition-patterns`, `react-best-practices` | `typecheck`, `test` |
| `e2e-implementer` | `playwright-best-practices` | `typecheck` |

Stop-хук срабатывает один раз в конце батча. Медленные проверки (integration-тесты бэкенда на Testcontainers и e2e) в него не входят. Их запускает оркестратор командой проверки из задачи. Хук должен быть защищён от зацикливания.

### 4. Pipeline разработки через OpenSpec

```
explore ─► propose ─► ревью артефактов ─► /takt-apply ─► финальная проверка ─► archive
(по желанию)  (Opus)      (человек)          (Opus + Sonnet)    (оркестратор)       (человек)
                                                 │ ▲
                     после каждого workspace     ▼ │
                                         ревью и коммит (человек)
```

1. **Explore** (по желанию). Обсуждение идеи до создания изменения.
2. **Propose.** Генерируются `proposal.md`, `specs/`, `design.md`, `tasks.md`. Формат задаётся правилами из `openspec/config.yaml`:
   - `context` фиксирует, что проект является pnpm-монорепозиторием, разработка идёт по TDD, а контракты меняются раньше бэкенда и фронтенда;
   - `rules.design` требует для каждого требования перечислить тестовые seams (публичный интерфейс и уровень теста). Так `tdd` получает seams из утверждённого дизайна и не спрашивает их у человека посреди apply;
   - `rules.tasks` требует, чтобы каждая задача начиналась с тега `[contracts]`, `[backend]`, `[frontend]` или `[e2e]`, была вертикальным срезом поведения внутри своего workspace, ссылалась на покрываемые сценарии из `specs/` и содержала команду проверки. Группа задач является единицей передачи исполнителю (батчем): в ней собраны связанные по смыслу задачи **одного** workspace, и их не больше пяти. Группы идут в порядке `contracts → backend → frontend → e2e`. Разбиение на батчи происходит при propose, поэтому человек проверяет его на ревью артефактов, и оркестратору не нужно собирать батчи самому.
3. **Ревью артефактов человеком.** Это главная точка контроля: после неё исполнители работают автономно.
4. **Apply через `/takt-apply`.** Основная сессия (Opus) работает как оркестратор и сама код не пишет. Скилл выполняет шаги 1–5 `openspec-apply-change` без изменений (выбор изменения, `openspec instructions apply --json`, чтение артефактов), а шаг реализации заменяет циклом:
   1. взять следующую группу с невыполненными задачами;
   2. передать её исполнителю по тегу вместе со ссылками на нужные сценарии и seams;
   3. после ответа **самостоятельно** запустить команду проверки каждой задачи группы;
   4. отметить `- [x]` у задач, чья проверка прошла. Не прошедшие задачи вернуть **тому же** исполнителю через `SendMessage` вместе с выводом тестов: у него сохранён контекст батча, поэтому это дешевле, чем запускать нового;
   5. остановиться и спросить человека при неясной задаче, проблеме в дизайне или выходе за рамки спецификации, как требует `openspec-apply-change`;
   6. после последней группы каждого workspace остановиться на контрольной точке: запустить `pnpm check`, показать отчёт по этому workspace и список файлов для коммита. Человек делает ревью и коммитит работу через `/git-commit`, после чего оркестратор переходит к следующему workspace.

   Контрольные точки дают четыре коммита на изменение (`contracts`, `backend`, `frontend`, `e2e`). Ревью одного workspace короче ревью всего изменения, а замечание к контрактам или бэкенду исправляется раньше, чем на них опирается фронтенд. Платой за это служат остановки пайплайна: оркестратор ждёт человека после каждого workspace.

   Исполнители работают **строго последовательно** в одном рабочем дереве. Только оркестратор пишет в `tasks.md`. Если сессия оборвалась посреди батча, код уже написан, а чекбоксы не отмечены. Тогда оркестратор восстанавливает прогресс, повторно запуская команды проверки невыполненных задач. В `operations.apply.guidance` записана строка, которая отправляет к `takt-apply`. Она страхует случай, когда запущен обычный `/openspec-apply-change`.

5. **Финальная проверка.** После последней задачи оркестратор запускает `pnpm check` и `pnpm test:e2e`.
6. **Ревью и коммит** делает человек на каждой контрольной точке, а последний коммит приходится на e2e после финальной проверки. Тесты пишет тот же исполнитель, что и код, поэтому на этом ревью человек проверяет и соответствие реализации сценариям из `specs/` и решениям из `design.md`.
7. **Archive.** Дельты спецификаций переносятся в `openspec/specs/`, изменение уходит в архив.

## Рассмотренные альтернативы

### Полностью автономный `.claude/` в каждом workspace

Каждый workspace держал бы свои агенты, settings и хуки. Claude Code при запуске из корня не обнаруживает вложенные `.claude/agents/` и не читает вложенные `settings.json`, поэтому оркестратор не увидел бы исполнителей. Запускать сессию из каждого workspace отдельно нельзя, потому что изменение OpenSpec затрагивает несколько workspaces.

### Плагин ponytail для всего проекта

Плагин «write less code» внедряет свои правила через хуки в каждый промпт и в каждого субагента. Это постоянный расход токенов у исполнителей и конфликт с правилом apply не сужать специфицированное поведение. Заявленные эффекты измерены самим автором.

### Дизайн-скиллы tasteskill и anthropics/frontend-design

Оба скилла настраивают агента на выразительный, рискованный визуальный стиль. Takt является плотным продуктовым интерфейсом на shadcn/ui, и маркетингового лендинга у него не будет. Качество интерфейса держится на последовательном применении дизайн-системы, поэтому вместо них берём `shadcn`. tasteskill к тому же добавляет Stop-хук с браузерной проверкой до 600 секунд на каждую остановку агента.

### nestjs-best-practices и vercel-react-best-practices без правок

Около 18 из 40 правил NestJS-скилла предписывают class-validator, Jest или TypeORM и противоречат стеку из ADR 00. React-скилл примерно на четверть состоит из правил для Next.js и RSC и советует SWR вместо TanStack Query. Без правок оба скилла тянули бы агента против принятых решений. Апстрим NestJS-скилла не обновлялся с июля 2026 года, поэтому vendored-форк почти ничего не теряет.

### Полный набор better-auth/skills или его плагин для Claude Code

В набор входят ещё `create-auth`, `organization-best-practices` и `two-factor-authentication-best-practices`. `create-auth` требует сначала задать человеку вопросы и по умолчанию строит интеграцию для Next.js, что ломает автономную фазу apply. Скилл про организации подталкивал бы агента к плагину `organization`, от которого ADR 00 отказался. Плагин из `.claude-plugin` содержит как раз `create-auth` и `best-practices`, а плагины в проект не ставятся.

### MCP-сервер документации Better Auth

Сервер `mcp.better-auth.com` даёт поиск по документации. Он подключается в `.claude/settings.json` и добавляет инструменты в каждую сессию, хотя нужен только в задачах аутентификации. Справочных скиллов и ссылок на документацию закреплённой версии для этих задач достаточно.

### web-design-guidelines, supabase-postgres-best-practices, tanstack-query-best-practices

Эти скиллы либо дублируют `shadcn` и правила workspace, либо имеют низкое качество, либо несут специфику чужой платформы.

### Роль оркестратора только в `operations.apply.guidance`

Это самый дешёвый вариант в сопровождении. Однако сгенерированный скилл apply прямо называет guidance необязательным советом, который выполняется, только если совместим со встроенным workflow. Делегирование кода меняет сам цикл apply, поэтому модель может его проигнорировать.

### Роль оркестратора в `CLAUDE.md`

`CLAUDE.md` загружается в каждую сессию, а роль оркестратора нужна только в apply. В остальных сессиях эта инструкция была бы шумом или мешала бы.

### Правка сгенерированного `openspec-apply-change` или кастомная схема OpenSpec

`openspec update` перезаписывает правки сгенерированного скилла. `apply.instruction` в кастомной схеме меняет только текст инструкции, а шаги «реализуй задачу и отметь чекбокс» остаются захардкоженными в скилле. Форк схемы к тому же приходится вручную синхронизировать со встроенной.

### Шаг `openspec-verify-change` перед archive

OpenSpec 2 содержит workflow `verify`, который сверяет реализацию со `specs/` и `design.md` по полноте, корректности и согласованности. Тесты он не запускает. Он не входит в профиль `core`, а профиль хранится только в глобальной конфигурации, поэтому его включение затронуло бы все проекты на машине. Для pet-проекта, где каждое изменение и так проходит ревью человека, дополнительный проход Opus не окупается.

### Профиль OpenSpec

Профиль определяет только набор установленных workflow и на поведение apply не влияет.

### Исполнители на Haiku

Haiku дешевле, но для TDD-реализации фич на NestJS и Prisma его качества недостаточно. Все исполнители работают на Sonnet.

### Одна задача на исполнителя

Каждый новый исполнитель заново загружает `CLAUDE.md`, предзагруженные скиллы и перечитывает тот же код. Если передавать по одной задаче, эти затраты повторяются на каждую задачу. Батч группой до пяти задач распределяет их на несколько задач и при этом оставляет контекст исполнителя достаточно коротким, чтобы он держал дисциплину TDD.

### Батчи, которые собирает оркестратор

Оркестратор мог бы сам объединять задачи по смыслу. Тогда разбиение было бы скрыто от ревью и менялось бы от запуска к запуску. Группы из `tasks.md` фиксируются при propose и проверяются человеком.

### Параллельные исполнители и изоляция через worktree

Параллельная работа в одном дереве рискует конфликтами в общих файлах и командах `pnpm`. Изоляция через `isolation: worktree` добавляет этап слияния. Порядок `contracts → backend → frontend` и так задаёт зависимости, поэтому выигрыш от параллельности мал.

## Последствия

**Положительные:**

- Агент получает только правила своего workspace, и контекст не засоряется чужим стеком.
- Код пишут дешёвые модели, а оркестратор и Stop-хуки проверяют результат тестами, не полагаясь на отчёт исполнителя.
- Seams для TDD утверждаются человеком на этапе дизайна, поэтому apply идёт без остановок на вопросы.
- Батчи по группам задач сокращают число запусков исполнителей, а их состав проверяет человек на ревью артефактов.
- Правила формата задач живут в OpenSpec и переживают `openspec update`.

**Отрицательные и риски:**

- **Предзагрузка вложенных скиллов не проверена.** Документация не говорит, найдёт ли поле `skills` агента из корня скилл, который лежит в `<workspace>/.claude/skills/`. Если не найдёт, стековые скиллы переносятся в корневой `.claude/skills/` и ограничиваются полем `paths:`.
- **Vendored-форки не получают обновлений апстрима.** Их нужно периодически сверять вручную.
- **У репозитория `better-auth/skills` не указана лицензия.** Репозиторий Takt публичный, поэтому скиллы Better Auth распространяются вместе с ним без разрешения правообладателя. Их нужно удалить из git или получить подтверждение лицензии.
- **Скиллы Better Auth описывают последнюю версию библиотеки, а проект закреплён на 1.7.29.** При расхождении приоритет у документации закреплённой версии и у ADR 00.
- **`takt-apply` зависит от шагов `openspec-apply-change`.** При обновлении OpenSpec нужно проверять, что замена шага реализации всё ещё согласуется со встроенным workflow.
- **Экономия заметна только на крупных изменениях.** Батчи сокращают число запусков исполнителей, но каждый запуск по-прежнему загружает `CLAUDE.md` и скиллы, а оркестратор на Opus читает все артефакты и повторяет проверки.
- **Stop-хуки агентов работают только в доверенной папке.** В неинтерактивном режиме (`-p`) они не срабатывают.
- **В большом батче исполнитель может нарушить TDD** и написать тесты для всех задач сразу. Это сдерживают лимит в пять задач на группу и проверка оркестратором каждой задачи отдельно.
- **Соответствие спецификации проверяет только человек.** Исполнитель сам пишет тесты к своему коду, и автоматической сверки со `specs/` нет. Сценарий, потерянный при генерации `tasks.md`, найдёт только ревью на шаге 6.
- **Без CI** финальная проверка держится на шаге 5 pipeline и на `pnpm check` перед коммитом.

**Что нужно сделать или отслеживать:**

- После установки проверить из корневой сессии, что каждый исполнитель видит свои скиллы и что Stop-хук блокирует завершение при падающем тесте.
- В корневом `CLAUDE.md` записать поправки к `tdd`: seams берутся из `design.md`. В `apps/backend/CLAUDE.md` разрешить integration-тестам проверять состояние PostgreSQL напрямую, потому что `tdd` считает такую проверку антипаттерном.
- В `apps/backend/CLAUDE.md` записать поправки к скиллам Better Auth: `cookieCache` и `secondaryStorage` не включаются, модели Better Auth в `schema.prisma` правятся вручную, а вывод `auth generate` только сверяется с ними, CLI запускается закреплённой версией, а не `@latest`.
- Очередь для фоновых задач выбрана в [ADR 03](03-background-jobs-queue-on-pg-boss.md), поэтому удалённое правило `micro-use-queues` нужно пересмотреть, когда появится пересчёт Пульса (M4).

## Ссылки

- [ADR 00. Структура репозитория и технический стек](00-repository-structure-and-tech-stack.md)
- [OpenSpec: customization](https://github.com/Fission-AI/OpenSpec/blob/main/docs/customization.md), [commands](https://github.com/Fission-AI/OpenSpec/blob/main/docs/commands.md)
- Claude Code: [memory и path-scoped rules](https://code.claude.com/docs/en/memory.md), [skills](https://code.claude.com/docs/en/skills.md), [subagents](https://code.claude.com/docs/en/sub-agents.md), [hooks](https://code.claude.com/docs/en/hooks.md), [large codebases](https://code.claude.com/docs/en/large-codebases.md), [settings](https://code.claude.com/docs/en/settings.md)
- [skills.sh](https://skills.sh/)
- Better Auth: [скиллы](https://better-auth.com/docs/ai-resources/skills), [репозиторий скиллов](https://github.com/better-auth/skills), [MCP-сервер документации](https://better-auth.com/docs/ai-resources/mcp)
