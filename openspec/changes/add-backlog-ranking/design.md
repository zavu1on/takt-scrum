# Design

## Context

Мотивация описана в proposal.md, требования описаны в `specs/backlog/spec.md`. Здесь собрано только то, что определяет подход.

- Контекст `issues` (`apps/backend/src/modules/issues/`) создан изменением `add-backlog`. Value object `BacklogRank` (`domain/backlog-rank.ts`) умеет `first()`, `after(rank)`, `of(value)` и `compareTo`: ранг является строкой из `0-9a-z`, `first()` равен `i00000`, а `after` прибавляет шаг `36^3` к первым шести символам или дописывает `i` при переполнении. Ранги сравниваются по кодам символов, поэтому все запросы по рангу сортируют `COLLATE "C"` через `$queryRaw`.
- `CreateIssueUseCase` в `UnitOfWork.run` сначала берёт номер через `INSERT ... ON CONFLICT (project_id) DO UPDATE ... RETURNING` в `issue_counters`. Эта блокировка строки счётчика выстраивает создания задач одного проекта в очередь до фиксации транзакции.
- `IssueRepository` содержит только `add` и `lastBacklogRank`. Агрегат `Issue` неизменяем и не умеет менять ранг. `issues_project_id_backlog_rank_idx` является обычным индексом `(project_id, backlog_rank)`.
- `IssuesController` висит на `organizations/:orgId/projects/:projectKey` под `@ProjectRoute()` и берёт права через `@RequireProjectPermission`. Право `ProjectPermissions.RankBacklog` (`rank_backlog`) уже есть в матрице `project-access`: у Lead и Member оно есть, у Viewer его нет.
- Фронтенд: виджет `widgets/backlog-section` рендерит `<ol aria-label="Бэклог">` из `BacklogIssueRow` (`entities/issue`), строки не фокусируются и не имеют действий. Кэш бэклога лежит под `issueKeys.backlog(orgId, key)`, а `useCreateIssueMutation` дописывает созданную задачу в этот кэш и инвалидирует его. Библиотеки drag and drop во фронтенде нет. Глобальное правило `prefers-reduced-motion` в `styles.css` ставит `transition-duration: 0.01ms !important`, поэтому оно перекрывает и inline-переходы.
- E2E: `tests/backlog.spec.ts` и фикстура `createIssue(account, organization, project, issue)` уже есть, а `tests/tenant-isolation.spec.ts` проверяет маршруты бэклога.

## Goals / Non-Goals

**Goals:**

- Перестановка меняет ранг только одной задачи и укладывается в одну короткую транзакцию без пересчёта списка.
- Между любыми двумя соседними рангами всегда есть место, поэтому перебалансировка рангов в MVP не нужна.
- Одновременные перестановки и создания задач одного проекта выполняются по очереди и не дают одинаковых рангов.
- Интерфейс переставляет строку сразу (NFR-PERF-03) и полностью управляется с клавиатуры (NFR-A11Y-02).

**Non-Goals:**

- Перетаскивание между секциями и секции спринтов (BKL-03 в M3, решение 1 журнала M2). Контракт перестановки расширится полем секции, когда секции появятся.
- Множественный выбор и перестановка нескольких задач сразу (BKL-05, Should).
- Перебалансировка длинных рангов и корзины Jira LexoRank.
- Запись перестановки в историю задачи. Историю вводит `add-issue-history`, и оно само решает, считается ли смена ранга изменением поля.
- Realtime-обновление порядка у других клиентов (NFR-PERF-04, M6). Другие клиенты видят новый порядок при следующей загрузке бэклога.
- Глобальные хоткеи раздела 14.4 PRD. `Alt+↑/↓` работают только в списке бэклога.

## Decisions

### D1. Ранг между соседями

```ts
class BacklogRank {
  // existing: first(), after(rank), of(value), compareTo(other), toString()
  /**
   * @returns a rank strictly between `lower` and `upper`; `null` means "no neighbour on this side".
   * @throws InvalidBacklogRankError when lower >= upper
   */
  static between(lower: BacklogRank | null, upper: BacklogRank | null): BacklogRank
}
```

- `between(null, null)` возвращает `first()`, а `between(lower, null)` возвращает `after(lower)`, поэтому перестановка в конец даёт такой же короткий ранг, как создание.
- В остальных случаях ранги читаются как дроби по основанию 36 (`0.d1d2...`), и результат является самой короткой строкой строго между `lower` и `upper`, которая не оканчивается символом `0`. Для `lower = null` нижней границей служит пустая строка.
- Правило «не оканчивается на `0`» сохраняет инвариант: ни один ранг проекта не равен другому рангу с дописанными нулями. Поэтому между любыми двумя различными рангами проекта всегда есть строка, и метод не может зайти в тупик. `after` этот инвариант тоже не нарушает: его результат больше всех рангов проекта.
- Каждая вставка в одно и то же место удлиняет ранг примерно на один символ за пять вставок. Перебалансировка не нужна: даже тысяча вставок в одно место даёт ранг около двухсот символов, а столбец `backlog_rank` имеет тип `text`.
- Альтернатива с пересчётом рангов всего списка отклонена, потому что BKL-01 и словарь PRD требуют перестановки без пересчёта списка.

### D2. Перестановка в домене и use case

```ts
class Issue {
  /** Gives the issue a new rank. */
  moveTo(rank: BacklogRank): void
}

interface MoveIssueInBacklogCommand {
  organizationId: string; projectId: string;
  issueId: string;
  /** The issue to put this one right after; `null` puts it at the top of the backlog. */
  afterIssueId: string | null;
}
```

`MoveIssueInBacklogUseCase.execute(command)` выполняется в `UnitOfWork.run`:

1. Если `afterIssueId === issueId`, бросается `IssueCannotFollowItselfError` до обращения к базе.
2. `issues.lockBacklog(projectId)` берёт ту же блокировку строки `issue_counters`, что и создание задачи (`SELECT ... FOR UPDATE`). Если строки нет, в проекте нет задач, и шаг 3 всё равно ответит `404`.
3. `issue = issues.findInProject(projectId, issueId)`, иначе `IssueNotFoundError`.
4. `lower = afterIssueId ? issues.findInProject(projectId, afterIssueId)?.rank : null`. Якорь не найден, и бросается `AnchorIssueNotFoundError`.
5. `upper = issues.nextBacklogRank(projectId, lower, issue.id)` возвращает наименьший ранг больше `lower` (или наименьший ранг бэклога при `lower = null`) среди задач проекта, кроме перемещаемой.
6. Если текущий ранг задачи уже лежит строго между `lower` и `upper`, задача уже стоит на месте, и запись не выполняется. Иначе `issue.moveTo(BacklogRank.between(lower, upper))` и `issues.updateRank(issue)`.

- Блокировка выстраивает перестановки и создания одного проекта в очередь. При уровне `READ COMMITTED` следующая транзакция читает ранги после фиксации предыдущей, поэтому две перестановки после одного якоря получают разные ранги, а создание видит новый последний ранг.
- Порядок проверок по ошибкам: `400 ISSUE_CANNOT_FOLLOW_ITSELF`, затем `404 ISSUE_NOT_FOUND`, затем `404 ANCHOR_ISSUE_NOT_FOUND`. Членство, проект и право проверяет `ProjectAccessGuard` раньше use case.
- Пропуск записи на шаге 6 сохраняет ранги, когда задачу отпустили на прежнем месте или поставили после её же предшественника.
- Новые ошибки домена `IssueNotFoundError`, `AnchorIssueNotFoundError` и `IssueCannotFollowItselfError` лежат в `issues.errors.ts`.

### D3. Порт и адаптер хранения

```ts
abstract class IssueRepository {
  // existing: add(issue), lastBacklogRank(projectId)
  abstract lockBacklog(projectId: string): Promise<void>;
  abstract findInProject(projectId: string, issueId: string): Promise<Issue | null>;
  abstract nextBacklogRank(projectId: string, after: BacklogRank | null, excludingIssueId: string): Promise<BacklogRank | null>;
  abstract updateRank(issue: Issue): Promise<void>;
}
```

- `PrismaIssueRepository.lockBacklog` выполняет `SELECT 1 FROM issue_counters WHERE project_id = $1::uuid FOR UPDATE` через `$queryRaw`.
- `nextBacklogRank` выполняет `WHERE project_id = $1 AND id <> $3 AND backlog_rank COLLATE "C" > $2 ORDER BY backlog_rank COLLATE "C" LIMIT 1`, а без `after` условие по рангу опускается.
- `updateRank` меняет `backlog_rank` и `updated_at`. `updated_at` меняется, потому что задача изменилась, даже если история этого не покажет.
- `InMemoryIssueRepository` из `testing/` получает те же методы, а `lockBacklog` в нём ничего не делает.
- Миграция заменяет индекс `(project_id, backlog_rank)` уникальным `issues_project_id_backlog_rank_key`. Он страхует от одинаковых рангов, если код блокировки ошибётся, так же как `UNIQUE (project_id, number)` страхует номер. Существующие ранги уникальны, потому что создания всегда шли по очереди.

### D4. HTTP API и контракты

| Маршрут | Право | Тело | Ответ | Ошибки |
| --- | --- | --- | --- | --- |
| `PUT /api/organizations/:orgId/projects/:projectKey/issues/:issueId/backlog-position` | `rank_backlog` | `moveIssueRequestSchema` | `204` | `400`, `400 ISSUE_CANNOT_FOLLOW_ITSELF`, `403 FORBIDDEN_PROJECT_ROLE`, `404 ORGANIZATION_NOT_FOUND`, `404 PROJECT_NOT_FOUND`, `404 ISSUE_NOT_FOUND`, `404 ANCHOR_ISSUE_NOT_FOUND` |

Область `packages/contracts/src/issues/issues.ts` дополняется:

```ts
moveIssueRequestSchema = z.strictObject({ afterIssueId: z.uuid().nullable() })   // ключ обязателен, null = начало
ISSUE_ERROR_CODES = ['EPIC_CANNOT_BE_ESTIMATED', 'ISSUE_NOT_FOUND', 'ANCHOR_ISSUE_NOT_FOUND', 'ISSUE_CANNOT_FOLLOW_ITSELF']
```

- Запрос называет только якорь (решение 2 ночного прогона). Клиент не передаёт ни индекс, ни второго соседа, поэтому запрос не устаревает от чужих перестановок и останется верным, когда фильтры `add-backlog-filters` скроют часть задач.
- `PUT` выбран, потому что повтор того же запроса даёт тот же порядок. Ответ `204` без тела: клиент уже показал новый порядок и после ответа перечитывает бэклог.
- Параметр `issueId`, который не является UUID, даёт `404 ISSUE_NOT_FOUND`: контроллер проверяет его `z.uuid().safeParse` и бросает `IssueNotFoundError`, чтобы приведение `::uuid` в запросе не падало.
- Тело без ключа `afterIssueId`, с не-UUID или с лишним полем даёт `400` от схемы.
- `ISSUE_NOT_FOUND` позже использует `add-issue-panel` для прямой ссылки на задачу.
- Изменения аддитивные: новая схема и новые коды. Переименований и удалений полей нет.

### D5. Фронтенд: слои FSD

| Слой | Слайс | Что внутри | Статус |
| --- | --- | --- | --- |
| widgets | `backlog-section` | список через `SortableIssueList` по праву `rank_backlog`, перемещение фокуса по строкам в `lib/use-row-focus.ts`, обработка `Alt+↑/↓`, живая область объявлений | правка |
| features | `rank-issue` | `useRankIssueMutation` в `api/`, `SortableIssueList` и `DragHandle` в `ui/`, `rankAnnouncements(t)` в `lib/` | новый |
| entities | `issue` | `moveIssue(issues, issueId, afterIssueId)` и `moveTarget(issues, fromIndex, toIndex)` в `model/reorder.ts`; `BacklogIssueRow` принимает ref, `tabIndex`, обработчики, `style` и слот `handle` | правка |
| shared | `i18n` | ключи `rank.*` в пространстве имён `backlog` в RU и EN | правка |
| — | `package.json` | `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities` | правка |

```ts
/** @returns the issues in the new order, the input is not changed */
function moveIssue(issues: IssueSummary[], issueId: string, afterIssueId: string | null): IssueSummary[];
/** @returns the request for moving the issue at `fromIndex` to `toIndex`, or null when nothing moves */
function moveTarget(issues: IssueSummary[], fromIndex: number, toIndex: number):
  { issueId: string; afterIssueId: string | null } | null;
```

- `moveTarget` возвращает `null`, если индексы совпадают или выходят за список. Иначе `afterIssueId` равен задаче, которая окажется перед перемещаемой в новом порядке, или `null` для первого места. И перетаскивание, и `Alt+↑/↓` получают запрос только через эту функцию.
- `useRankIssueMutation(orgId, key)` отправляет `PUT` и обновляет кэш оптимистично: `onMutate` отменяет загрузку бэклога, запоминает снимок и записывает `moveIssue` в кэш. `onError` возвращает снимок, показывает toast «Не удалось изменить порядок», а на `403 FORBIDDEN_PROJECT_ROLE` дополнительно инвалидирует проект, потому что роль могла измениться. `onSettled` инвалидирует бэклог, только когда других перестановок в полёте нет (`queryClient.isMutating({ mutationKey })`), чтобы ответ первой из быстрых перестановок не откатил вторую на экране.
- Мутация одна на список, и быстрые нажатия отправляют запросы по очереди в порядке нажатий. Сервер ставит каждую задачу относительно якоря, поэтому итог совпадает с тем, что пользователь видит на экране.

### D6. Перетаскивание на dnd-kit

- Новые зависимости `@dnd-kit/core`, `@dnd-kit/sortable` и `@dnd-kit/utilities` (решение 1 ночного прогона). Причина: NFR-A11Y-02 требует клавиатурной альтернативы перетаскиванию, а dnd-kit даёт клавиатурный сенсор, объявления для экранного диктора и поддержку касаний без своей реализации. Библиотека пригодится доске спринта (BRD-01) и перетаскиванию между секциями в M3. dnd-kit не является библиотекой анимации, поэтому ADR 04 не меняется: движение задаётся CSS-переходами с токенами `--duration-micro` и `--ease-soft`.
- `SortableIssueList({ issues, canRank, onMove, renderRow })` оборачивает список в `DndContext` и `SortableContext` со стратегией `verticalListSortingStrategy` и модификатором вертикальной оси. Сенсоры: `PointerSensor` с порогом 4px и `KeyboardSensor` с `sortableKeyboardCoordinates`. Без права `useSortable` отключён, и ручка не рендерится.
- Ручка `DragHandle` является кнопкой с иконкой Lucide `grip-vertical` и доступным именем «Переместить TKT-1». Перетаскивание начинается только с ручки, поэтому клик по строке остаётся свободным для карточки задачи из `add-issue-panel`. На ручке стоит `touch-action: none`.
- Поднятую строку рисует `DragOverlay`: тень и `scale(1.02)` по разделу 15.5 PRD. Исходное место строки остаётся подсвеченным прямоугольником с пунктирной границей и фоном `bg-muted`, он показывает место назначения и сдвигается вместе с соседями.
- `onDragEnd` переводит индексы `active` и `over` в запрос через `moveTarget` и вызывает мутацию. Отпускание на прежнем месте и `Esc` (`onDragCancel`) запроса не отправляют.
- Объявления dnd-kit (`announcements` и `screenReaderInstructions`) берутся из словаря через `rankAnnouncements(t)`: «Задача TKT-3 поднята, позиция 3 из 3», «Задача TKT-3 перемещена на позицию 1 из 3», «Перемещение TKT-3 отменено» и инструкция «Нажмите пробел, чтобы поднять задачу, стрелки, чтобы переместить, пробел, чтобы отпустить, Esc, чтобы отменить».

### D7. Клавиатура: фокус по строкам и `Alt+↑/↓`

- Список является одной точкой табуляции (решение 3 ночного прогона): у строки с активной задачей `tabIndex=0`, у остальных `-1`. Активная задача хранится в виджете по идентификатору, а не по индексу, поэтому после перестановки фокус остаётся на той же задаче. Если активной задачи больше нет в списке, активной становится первая строка.
- `↑` и `↓` без модификаторов на строке переводят фокус на соседнюю строку и вызывают `preventDefault`, чтобы страница не прокручивалась. На краях фокус остаётся на месте.
- `Alt+↑` и `Alt+↓` на строке при праве `rank_backlog` строят запрос `moveTarget(issues, index, index ∓ 1)`, вызывают мутацию и после обновления кэша возвращают фокус на строку той же задачи эффектом по её идентификатору. React переносит узел строки при смене порядка, и фокус может потеряться, поэтому эффект ставит его явно. На краях и без права клавиша ничего не делает. Проверяется `event.altKey` и `event.key`, поэтому `Option+↑` на macOS работает так же.
- Клавиши обрабатываются на строке, а не на ручке. Когда фокус стоит на ручке, клавиатурой управляет сенсор dnd-kit, и обработчик строки пропускает события, цель которых не сама строка.
- Перестановка хоткеем объявляется в визуально скрытой области `aria-live="polite"` виджета тем же текстом «Задача TKT-3 перемещена на позицию 2 из 3».
- Строка получает видимый фокус-индикатор `focus-visible:ring` из токенов.

### D8. UX: строка бэклога с ручкой

Отступы следуют сетке 4px, цвета берутся только из токенов, движение следует ADR 04.

```
1280px, Lead
+----------------------------------------------------------------------------+
| Бэклог                                                  3 задачи · 8 SP    |
| [⋮⋮] [bug] Bug     TKT-1   Падает вход                               [5]   |
| [⋮⋮] [bookmark] Story TKT-2 Онбординг                    (фокус: кольцо)   |
| [⋮⋮] [check-square] Task TKT-3 Настроить CI                          [3]   |
| + Создать задачу                                                           |
+----------------------------------------------------------------------------+

Во время перетаскивания:
| [⋮⋮] [bug] Bug     TKT-1   Падает вход                               [5]   |
| ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ (место назначения, bg-muted) ─ ─ ─ ─ ─ ─ ─ ─ ┐ |
|   ╔══════════════════════════════════════════════════════════════════╗     |
|   ║ [⋮⋮] [check-square] Task TKT-3 Настроить CI  (тень, scale 1.02)  ║     |
|   ╚══════════════════════════════════════════════════════════════════╝     |
| [⋮⋮] [bookmark] Story TKT-2 Онбординг                                      |

Viewer: та же строка без ручки и без отступа под неё.
390px: ручка остаётся первой в строке, название переносится под ключ, как в add-backlog.
```

- Ручка имеет размер не меньше 24×24 px (WCAG 2.5.8) и цвет `text-muted-foreground`, при наведении и фокусе цвет становится `text-foreground`.
- Курсор на ручке `grab`, во время перетаскивания `grabbing`.

### D9. Документы

- `apps/backend/CLAUDE.md`: в описание контекста `issues` добавить правило «перестановка и создание задачи берут блокировку строки `issue_counters` проекта, ранги проекта уникальны, а `BacklogRank.between` никогда не возвращает ранг, оканчивающийся на `0`».

## Risks / Trade-offs

- [Ранг растёт при многократной вставке в одно место] → около одного символа за пять вставок; перебалансировку можно добавить отдельным изменением, если ранги станут длинными, и формат ранга при этом не меняется.
- [Блокировка проекта выстраивает перестановки и создания в очередь] → транзакция короткая (четыре запроса), а проекты разных команд не мешают друг другу.
- [Последняя перестановка побеждает, и пользователь может не заметить чужую перестановку] → решение помечено needs-review (решение 2 ночного прогона); другие клиенты видят итог при следующей загрузке бэклога, а realtime появится в M6.
- [jsdom не считает геометрию, поэтому перетаскивание dnd-kit нельзя проверить компонентным тестом] → компонентные тесты проверяют ручки, право, `Alt+↑/↓`, откат и объявления, функция `moveTarget` проверяется unit-тестом, а сам жест мышью и с клавиатуры через ручку проверяет e2e.
- [Новая зависимость увеличивает бандл примерно на 15 КБ gzip] → страница бэклога и будущая доска используют её вместе, а отдельной системы движения библиотека не добавляет.
- [Уникальный индекс рангов может не создаться на базе с одинаковыми рангами] → создания задач всегда шли под блокировкой, поэтому одинаковых рангов нет; в dev-базе миграция при ошибке пересоздаётся `db:reset`.

## Migration Plan

1. Миграция Prisma, созданная `db:migrate`, удаляет индекс `issues_project_id_backlog_rank_idx` и создаёт уникальный индекс `(project_id, backlog_rank)`. Данные не меняются.
2. Новых переменных окружения и сервисов нет. Во фронтенд добавляются три пакета dnd-kit.
3. Откат: удаление маршрута и use case возвращает поведение `add-backlog`, а обратная миграция возвращает обычный индекс. Ранги, вычисленные `between`, остаются корректными для `after`.

## Test seams

Уровни: «контракты» (тест схемы в `@takt/contracts`), «domain unit» (агрегат или value object без моков), «use case unit» (use case на fake-адаптерах из `testing/`), «backend integration» (supertest через `createTestApp()` или адаптер на PostgreSQL в Testcontainers), «frontend unit» (чистая функция модели в Vitest), «frontend component» (Testing Library и MSW через `renderWithProviders`), «e2e» (Playwright).

| Требование | Сценарии | Workspace | Публичный интерфейс | Уровень |
| --- | --- | --- | --- | --- |
| backlog: Перестановка задачи в бэклоге | все сценарии (тело запроса) | contracts | `moveIssueRequestSchema.safeParse` | контракты |
| backlog: Ошибки перестановки | все сценарии (коды) | contracts | `issueErrorCodeSchema.safeParse` | контракты |
| backlog: Ранг между соседями | все сценарии | backend | `BacklogRank.between`, `compareTo` | domain unit |
| backlog: Перестановка задачи в бэклоге | Перестановка вниз, Перестановка вверх, Перестановка в начало, Перестановка в конец, Задача уже стоит после якоря, Новая задача после перестановки | backend | `MoveIssueInBacklogUseCase`, затем `GetBacklogUseCase` и `CreateIssueUseCase` на in-memory адаптерах | use case unit |
| backlog: Ранг между соседями | Ранги соседей не меняются | backend | `MoveIssueInBacklogUseCase` на `InMemoryIssueRepository` | use case unit |
| backlog: Ошибки перестановки | все сценарии | backend | `MoveIssueInBacklogUseCase` на in-memory адаптерах | use case unit |
| backlog: Одновременная перестановка | все сценарии | backend | `MoveIssueInBacklogUseCase` и `CreateIssueUseCase` в параллельных `UnitOfWork.run` на `PrismaIssueRepository` | backend integration |
| backlog: Перестановка задачи в бэклоге, Ранг между соседями | Перестановка в начало, Ранги соседей не меняются | backend | `PrismaIssueRepository.findInProject`, `nextBacklogRank`, `updateRank` | backend integration |
| backlog: Перестановка задачи в бэклоге, Ошибки перестановки, Ранг между соседями | все сценарии | backend | `PUT /api/organizations/:orgId/projects/:projectKey/issues/:issueId/backlog-position`, затем `GET .../backlog` | backend integration |
| backlog: Право ранжировать бэклог | все сценарии | backend | `PUT .../backlog-position` от Member, Owner вне проекта, неявного и явного Viewer | backend integration |
| backlog: Изоляция перестановки | все сценарии | backend | `PUT .../backlog-position` в `tenant-isolation.int-spec.ts` и для `BET` по адресу «Acme» | backend integration |
| backlog: Перестановка хоткеями, Перетаскивание задачи | Отпускание на прежнем месте, Alt+↑ на первой строке, Подъём на первое место | frontend | `moveIssue`, `moveTarget` | frontend unit |
| backlog: Клавиатурная навигация по бэклогу | все сценарии | frontend | `BacklogSection` через `user.keyboard` (`Tab`, `↑`, `↓`, `Shift+Tab`) | frontend component |
| backlog: Перестановка хоткеями | все сценарии | frontend | `BacklogSection` с правом `rank_backlog`: `Alt+↑/↓`, запрос MSW, фокус и текст живой области | frontend component |
| backlog: Откат порядка при ошибке | все сценарии | frontend | `BacklogSection` с ответом MSW `500` и с задержанным ответом | frontend component |
| backlog: Перестановка по праву | все сценарии | frontend | `BacklogSection` с правами Viewer и Member | frontend component |
| backlog: Перетаскивание задачи | Объявление для экранного диктора | frontend | `rankAnnouncements(t)` | frontend unit |
| backlog: Перетаскивание задачи | Перетаскивание мышью, Перетаскивание с клавиатуры, Отмена перетаскивания | e2e | Lead перетаскивает строку мышью за ручку, затем переставляет с клавиатуры через ручку, отменяет перетаскивание `Esc` и видит порядок после перезагрузки | e2e |
| backlog: Клавиатурная навигация по бэклогу, Перестановка хоткеями | Вход в список, Стрелки перемещают фокус, Alt+↑ поднимает задачу, Несколько нажатий подряд | e2e | Lead входит в список `Tab`, переходит стрелками, нажимает `Alt+↑` дважды и видит порядок после перезагрузки | e2e |
| backlog: Перестановка по праву, Право ранжировать бэклог | Viewer без ручек, Alt+↑ у Viewer, Неявный Viewer | e2e | неявный Viewer видит бэклог без ручек, `Alt+↑` не меняет порядок, а `PUT` его сессией отвечает `403` | e2e |
| backlog: Изоляция перестановки | Перестановка в чужой организации | e2e | `tenant-isolation.spec.ts`: `PUT .../backlog-position` чужой организации через API | e2e |

Сценарии без e2e (одновременная перестановка, ошибки якоря и самоссылки, Member и Owner через API, многократная вставка, откат при ошибке сервера, порядок до ответа, отпускание на прежнем месте, край списка, возврат фокуса `Shift+Tab`, объявления) проверяются domain, integration и компонентными тестами. Гонку нельзя надёжно воспроизвести в браузере, ошибку сервера и задержку ответа e2e не может вызвать без подмены бэкенда, а остальные сценарии являются вариантами одного маршрута или одного обработчика клавиш и не являются отдельными пользовательскими путями.

## Decisions from the night run

| # | Вопрос | Ответ | Кто решил |
| --- | --- | --- | --- |
| 1 | Чем реализовать drag and drop во фронтенде, где библиотеки ещё нет? | `@dnd-kit/core` и `@dnd-kit/sortable`: PRD разрешает добавлять сторонние библиотеки под конкретную задачу при реализации, а NFR-A11Y-02 требует клавиатурной альтернативы перетаскиванию, которую dnd-kit даёт из коробки. Зависимость и её причина записаны в D6 (класс consistent). | координатор |
| 2 | Что содержит запрос перестановки и что происходит при одновременных перестановках? | Клиент передаёт только якорь (после задачи Y или в начало при `null`). Сервер ставит задачу между Y и текущим следующим за Y под блокировкой проекта. Одновременные перестановки не отклоняются, побеждает последняя; `404`, если Y нет в бэклоге проекта, `400`, если Y совпадает с перемещаемой задачей. Ответ предварительный (needs-review), потому что PRD не задаёт поведение одновременного ранжирования (D2, D4). | координатор |
| 3 | Какую задачу двигают `Alt+↑/↓` и как клавиатура до неё добирается? | Список бэклога является одной точкой табуляции с перемещением фокуса: `↑/↓` переводят фокус, `Alt+↑/↓` двигают задачу в фокусе на одно место и оставляют фокус на ней, на краях ничего не происходит. Viewer перемещает фокус, но `Alt+↑/↓` у него ничего не делают. У каждой строки есть ручка «Переместить KEY-N» для мыши и клавиатурного перетаскивания dnd-kit (класс consistent, D7). | координатор |
| 4 | Как вычисляется ранг между соседями? | Самая короткая строка по основанию 36 строго между соседями, которая не оканчивается на `0`; перестановка в конец использует `after`, а перебалансировки нет (D1). | своё допущение |
| 5 | Как сервер защищает ранги от гонок? | Перестановка берёт ту же блокировку строки `issue_counters`, что и создание задачи, а уникальный индекс `(project_id, backlog_rank)` страхует от ошибки кода (D2, D3). | своё допущение |
| 6 | Какой маршрут и ответ у перестановки? | `PUT .../issues/:issueId/backlog-position` с телом `{ afterIssueId }`, право `rank_backlog`, ответ `204` без тела; не-UUID в адресе даёт `404 ISSUE_NOT_FOUND` (D4). | своё допущение |
| 7 | Меняется ли ранг, если задачу отпустили на прежнем месте или поставили после её предшественника? | Нет: интерфейс не отправляет запрос, а сервер пропускает запись, если ранг уже лежит между новыми соседями (D2, D6). | своё допущение |
| 8 | Как интерфейс показывает перестановку до ответа сервера и при ошибке? | Оптимистично меняет кэш бэклога, при ошибке возвращает снимок и показывает «Не удалось изменить порядок»; текст toast в PRD не задан (D5). | своё допущение |
| 9 | Откуда начинается перетаскивание? | Только с ручки, чтобы клик по строке остался для карточки задачи из `add-issue-panel` (D6). | своё допущение |
| 10 | Как выглядят поднятая строка и место назначения? | `DragOverlay` с тенью и `scale(1.02)` по разделу 15.5 PRD, а исходное место подсвечено пунктирной рамкой на `bg-muted` (D6, D8). | своё допущение |
| 11 | Какие тексты слышит экранный диктор? | Объявления «поднята», «перемещена на позицию N из M» и «отменено» из словаря `backlog`, и то же объявление после `Alt+↑/↓`; PRD их не задаёт (D6, D7). | своё допущение |
| 12 | Попадает ли перестановка в историю задачи? | Нет, истории ещё нет; `add-issue-history` само решит, считать ли смену ранга изменением поля. `updated_at` задачи при перестановке меняется (D3, Non-Goals). | своё допущение |
| 13 | Видят ли другие клиенты перестановку сразу? | Нет, при следующей загрузке бэклога; realtime входит в M6 (Non-Goals). | своё допущение |
