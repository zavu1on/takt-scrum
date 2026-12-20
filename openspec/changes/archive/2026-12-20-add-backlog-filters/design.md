# Design

## Context

Мотивация описана в proposal.md, требования описаны в `specs/backlog-filters/spec.md` и `specs/backlog/spec.md`. Здесь собрано только то, что определяет подход.

- Бэкенд, контекст `issues` (`apps/backend/src/modules/issues/`). `GET organizations/:orgId/projects/:projectKey/backlog` отдаёт все неудалённые задачи проекта одной секцией. `PrismaBacklogQuery.backlogIssues` читает их через `$queryRaw` с сортировкой `backlog_rank COLLATE "C"`, `GetBacklogUseCase` оборачивает список в секцию, а `issue.mapper.ts` (`toBacklogIssue`) строит тело по `backlogResponseSchema`. В юнит-тестах use case используется `testing/in-memory-backlog.query.ts`.
- В таблице `issues` уже есть `assignee_id`, `parent_id` (эпик), `description` (`jsonb`, `NULL` без описания) и `acceptance_criteria` (`jsonb`, по умолчанию `[]`), метки лежат в `issue_labels (issue_id, label_id)`. Удаление эпика отвязывает дочерние задачи, удаление метки каскадно удаляет связи, а исполнитель снимается при потере права (решение 25 журнала M2). Поэтому значения в бэклоге всегда ссылаются на живые эпики, метки и назначаемых участников.
- Фронтенд очищает пустое описание до `null` (`features/edit-issue/ui/editable-description.tsx`), поэтому «нет описания» в базе означает `description IS NULL`.
- Контракты: `issueSummarySchema` используют ответ создания задачи, строки бэклога и, через `extend`, карточка `issueDetailSchema`, где исполнитель, эпик и метки уже лежат объектами.
- Фронтенд. Страница `pages/project-backlog` рендерит виджет `widgets/backlog-section` и поверх него `widgets/issue-panel` на `.../issues/:issueKey`. Виджет строит список из кэша `issueKeys.backlog(orgId, key)`, считает заголовок через `sectionTotals` (`entities/issue`), переставляет задачи через `moveTarget` и `moveIssue` (`entities/issue/model/reorder.ts`) и `useRankIssueMutation` (`features/rank-issue`), а фокус строк держит `lib/use-row-focus.ts`, который уже переходит на первую строку, если активной строки больше нет. `useCreateIssueMutation` дописывает созданную задачу в кэш бэклога, а `useUpdateIssueMutation` меняет поля строки оптимистично и инвалидирует бэклог в `onSettled`.
- Источники значений фильтров уже есть: `projectMembersQuery` (`entities/project`) для исполнителей, `projectLabelsQuery` (`entities/label`) для меток, эпики берутся из самого бэклога, как в `features/edit-issue/ui/epic-picker.tsx`. В `shared/ui` есть `popover`, `command`, `toggle`, `input` и `button`.
- E2E: фикстуры `createIssue` и `updateIssue` в `e2e/fixtures/index.ts`, сценарии бэклога лежат в `tests/backlog.spec.ts` и `tests/backlog-ranking.spec.ts`.

## Goals / Non-Goals

**Goals:**

- Фильтры и поиск срабатывают мгновенно, без запросов к серверу, на уже загруженном бэклоге.
- Правило Definition of Ready живёт в домене одной функцией, которую переиспользует индикатор BKL-06.
- Ранжирование, клавиатурная навигация и создание задачи продолжают работать при активном фильтре без изменений бэкенда.

**Non-Goals:**

- Индикатор DoR в строке бэклога и подсказки PO по DoR (BKL-06, Should). Сервер отдаёт признак, но строка его не показывает.
- Фильтрация на сервере, пагинация бэклога и сохранённые наборы фильтров.
- Показ исполнителя, эпика и меток в строке бэклога. Строка остаётся такой, как её оставили `add-issue-panel` и `add-issue-blocking-and-deletion`.
- Глобальный хоткей `/` для поиска (раздел 14.4 PRD, M6) и быстрый фильтр «Только мои» (BRD-03, доска M3).
- Фильтр по статусу: BKL-04 его не называет.
- Сохранение фильтров при переходе из карточки по ссылке на блокирующую задачу и при переходе на другие страницы проекта.

## Decisions

### D1. Задача бэклога в контракте

```ts
export const backlogIssueSchema = issueSummarySchema.extend({
  assigneeId: z.string().nullable(), // user ids come from Better Auth, like issueUserSchema.userId
  epicId: z.uuid().nullable(),
  labelIds: z.array(z.uuid()),
  ready: z.boolean(),
});
export type BacklogIssue = z.infer<typeof backlogIssueSchema>;

export const backlogSectionSchema = z.object({
  kind: backlogSectionKindSchema,
  issues: z.array(backlogIssueSchema),
});
```

- Изменение аддитивное по JSON: поля не удаляются и не переименовываются. Но тип `BacklogSection['issues'][number]` становится `BacklogIssue`, поэтому компиляция ломается в местах, которые кладут `IssueSummary` в кэш бэклога или строят элемент секции:
  - бэкенд: `toBacklogIssue` в `presentation/issue.mapper.ts`;
  - фронтенд: `withIssue` в `features/create-issue/api/use-create-issue-mutation.ts`, хелперы `makeIssue` и `backlogIs` в `src/test/issues.ts`, типы параметров в `widgets/backlog-section/lib/use-row-focus.ts`, `features/rank-issue/ui/sortable-issue-list.tsx`, `entities/issue/model/reorder.ts` и `entities/issue/ui/backlog-issue-row.tsx`. Функции, которым нужны только поля сводки, принимают `IssueSummary` или `Pick<...>` и не меняются.
- `withIssue` превращает ответ создания в `BacklogIssue` с `assigneeId: null`, `epicId: null`, `labelIds: []` и `ready: false`. У новой задачи нет исполнителя, эпика, меток, описания и критериев, поэтому значения точные, а не заглушка.
- Альтернатива расширить сам `issueSummarySchema` отклонена: тогда ответ создания и карточка получили бы `assigneeId` рядом с объектом `assignee`, и данные карточки задублировались бы.

### D2. Правило Definition of Ready в домене

```ts
// apps/backend/src/modules/issues/domain/definition-of-ready.ts
export interface ReadinessFacts {
  type: IssueTypes;
  storyPoints: number | null;
  hasDescription: boolean;
  acceptanceCriteriaCount: number;
}
/** BKL-06: an issue is ready for a sprint when it has an estimate, a description and at least one acceptance criterion. Epics are never ready. */
export function isReadyForSprint(facts: ReadinessFacts): boolean
```

- Функция принимает факты, а не агрегат `Issue`, потому что бэклог читается моделью чтения без загрузки агрегатов. Проверка эпика явная, хотя эпик и так без оценки: правило не должно зависеть от инварианта другого места.
- Отмеченность критериев не учитывается, считается только их наличие.
- Альтернатива вычислять признак целиком в SQL отклонена: правило бизнеса уходит из домена, и индикатор BKL-06 должен был бы повторить его.

### D3. Поля фильтров в модели чтения

- `BacklogIssueView` получает `assigneeId`, `epicId`, `labelIds`, `hasDescription` и `acceptanceCriteriaCount`. `PrismaBacklogQuery` добавляет в существующий запрос `i.assignee_id`, `i.parent_id AS epic_id`, `i.description IS NOT NULL AS has_description`, `jsonb_array_length(i.acceptance_criteria) AS criteria_count` и `ARRAY(SELECT il.label_id FROM issue_labels il WHERE il.issue_id = i.id ORDER BY il.label_id) AS label_ids`. Подзапрос идёт по первичному ключу `issue_labels`, поэтому не меняет порядок сложности запроса бэклога.
- `GetBacklogUseCase` строит элемент секции из view: копирует поля сводки и фильтров и вычисляет `ready` через `isReadyForSprint`. `hasDescription` и `acceptanceCriteriaCount` наружу не уходят. Тип элемента `BacklogSection` в `application/use-cases/backlog-section.ts` получает поля `assigneeId`, `epicId`, `labelIds` и `ready`.
- `InMemoryBacklogQuery` вычисляет те же поля из агрегатов `InMemoryIssueRepository`, чтобы юнит-тесты use case проверяли правило на реальных задачах.
- Новых маршрутов, прав и миграций нет, поэтому `tenant-isolation.int-spec.ts` не меняется.

### D4. Модель фильтра на фронтенде

Новая фича `features/filter-backlog`:

```ts
export const NONE = 'none';
export interface BacklogFilter {
  types: IssueType[];
  priorities: IssuePriority[];
  epicIds: string[];     // epic ids or NONE
  assigneeIds: string[]; // user ids or NONE
  labelIds: string[];
  ready: boolean;
  query: string;
}
export function readBacklogFilter(params: URLSearchParams): BacklogFilter
export function writeBacklogFilter(params: URLSearchParams, filter: BacklogFilter): URLSearchParams
export function isBacklogFilterActive(filter: BacklogFilter): boolean
/** Drops ids that are not among the loaded options; a list that is not loaded yet keeps its ids. */
export function knownValues(filter: BacklogFilter, options: BacklogFilterOptions): BacklogFilter
export function matchesBacklogFilter(issue: BacklogIssue, filter: BacklogFilter): boolean
export function useBacklogFilter(): [BacklogFilter, (next: BacklogFilter) => void]
```

- Параметры адреса повторяются по значению: `?type=bug&type=story&priority=high&epic=<uuid>&epic=none&assignee=<userId>&label=<uuid>&ready=1&q=вход`. Неизвестные значения `type` и `priority` отбрасываются при чтении, а неизвестные идентификаторы отбрасывает `knownValues`, когда список значений загружен. Адрес не переписывается при чтении.
- `useBacklogFilter` читает и пишет `useSearchParams` с `replace: true`, поэтому ввод в поиск и клики по фильтрам не засоряют историю браузера, а кнопка «Назад» уводит со страницы, а не откатывает фильтры.
- `matchesBacklogFilter`: пустой список значений фильтра пропускает все задачи, внутри списка значения объединяются через «или», фильтры между собой через «и». Поиск берёт `query.trim()`, сравнивает через `toLowerCase()` и проверяет вхождение в `title` или `key`. Метка подходит, если пересечение `issue.labelIds` и выбранных меток не пусто. `ready` проверяет `issue.ready`.
- Альтернатива хранить фильтр в состоянии компонента отклонена решением координатора (вопрос 4): фильтры теряются при перезагрузке, и ссылкой нельзя поделиться.

### D5. Панель фильтров

- Компонент `BacklogFilterBar` в `features/filter-backlog/ui` принимает `filter`, `onChange` и `options` (эпики, исполнители, метки) и рендерит в одну строку с переносом: поле `type="search"` с доступным именем «Поиск по названию и ключу», пять кнопок-фильтров, переключатель «Готово к спринту» (`Toggle`, `aria-pressed`) и кнопку «Сбросить фильтры», если фильтр активен.
- Кнопка фильтра открывает `Popover` со списком `Command`, где каждое значение отмечается флажком (`role="option"`, `aria-selected`), и показывает число выбранных значений, например «Тип · 2». Список не закрывается после выбора, чтобы можно было выбрать несколько значений.
- Значения: «Тип» и «Приоритет» из `ISSUE_TYPES` и `ISSUE_PRIORITIES` с подписями из словаря `issue`; «Эпик» из задач типа `epic` текущего бэклога в порядке бэклога и «Без эпика» первым; «Исполнитель» из `projectMembersQuery` без роли `viewer` и «Без исполнителя» первым, как в `AssigneePicker`; «Метка» из `projectLabelsQuery`.
- Фичи не импортируют друг друга, поэтому `Picker` из `features/edit-issue` не переиспользуется; общие кусочки берутся из `shared/ui`.

### D6. Отфильтрованная секция

- Виджет `backlog-section` вызывает `useBacklogFilter`, строит `options`, применяет `knownValues` и считает `visible = issues.filter(matchesBacklogFilter)`. Список, `useRowFocus`, `SortableIssueList` и обработка `Alt+↑/↓` получают `visible`, а не весь бэклог.
- Заголовок: без активного фильтра используется прежний ключ `totals`. С активным фильтром используется новый ключ `totalsFiltered` с `shown`, `count` и `points`, где `shown` и `points` считаются по `visible`, а `count` равен числу всех задач секции. Плюрализация идёт по `count`, потому что после «из» существительное стоит в родительном падеже: «1 из 21 задачи», «2 из 5 задач».
- Пустой результат при непустом бэклоге показывает «Нет задач по выбранным фильтрам» и кнопку «Сбросить фильтры» вместо подсказки пустого бэклога. Пустой бэклог без задач показывает прежнюю подсказку, даже если фильтр активен.
- Поле быстрого создания работает как раньше. Созданная задача попадает в кэш, и если она не подходит под фильтр, то не показывается, а общее число в заголовке растёт.

### D7. Перестановка в отфильтрованном списке

- `moveTarget(visible, from, to)` уже вычисляет якорь среди переданного списка: соседа выше нового места или `null` для первого места. Для отфильтрованного списка это ровно правило спеки: задача встаёт после видимой строки выше или в начало всего бэклога. Бэкенд (решение 21 журнала M2) ставит задачу после якоря в полном бэклоге, а `moveIssue` делает то же в полном кэше, поэтому оптимистичный порядок совпадает с серверным.
- Объявления `rankAnnouncements` и текст `rank.moved` считают позицию и общее число по `visible`, потому что диктор описывает то, что пользователь видит.
- Перетаскивание идёт только между видимыми строками, `SortableIssueList` получает `visible`.

### D8. Фильтры при открытии и закрытии карточки

- `ProjectBacklogPage` передаёт текущий `location.search` во все переходы между бэклогом и карточкой: `onOpenIssue`, `onClose`, `onDeleted` и `onKeyResolved` вызывают `navigate({ pathname, search: location.search }, ...)`. Маршрут `.../issues/:issueKey` рендерит ту же страницу, поэтому фильтр читается из того же адреса, и список под карточкой остаётся отфильтрованным.
- Правка в карточке уже инвалидирует кэш бэклога в `onSettled`, поэтому после ответа сервера строка получает новые `assigneeId`, `epicId`, `labelIds` и `ready`, и фильтр применяется к новому состоянию. Оптимистичная правка строки (`withRow`) копирует только поля сводки. Альтернатива пересчитывать поля фильтров оптимистично отклонена: `ready` нельзя вычислить без описания и критериев, которых нет в строке, а задержка до ответа сервера короткая.
- Если строка в фокусе пропала из видимого списка, `useRowFocus` уже переводит активную строку на первую видимую. Возврат фокуса после закрытия карточки (`focusIssueKey`) на скрытую задачу ничего не делает.

## Test seams

| Требование | Сценарии | Workspace | Публичный интерфейс | Уровень |
| --- | --- | --- | --- | --- |
| backlog: Бэклог из секций | Исполнитель, эпик и метки в секции | contracts | `backlogIssueSchema`, `backlogResponseSchema` | contracts unit |
| backlog: Бэклог из секций | Исполнитель, эпик и метки в секции | backend | `GetBacklogUseCase.execute` на `InMemoryBacklogQuery` | use case unit |
| backlog: Бэклог из секций | Исполнитель, эпик и метки в секции, Задачи в секции | backend | `PrismaBacklogQuery.backlogIssues`, `GET .../backlog` | backend integration |
| backlog: Сумма оценок секции | Сумма видимых задач при фильтре, Сумма после сброса фильтров | frontend | виджет `BacklogSection` | frontend component |
| backlog: Сумма оценок секции | Сумма видимых задач при фильтре, Сумма после сброса фильтров | e2e | фильтр по типу и сброс на странице бэклога | e2e |
| backlog-filters: Признак готовности к спринту | Готовая задача, Задача без оценки, Задача без описания, Задача без критериев приёмки, Эпик | backend | `isReadyForSprint` | domain unit |
| backlog-filters: Признак готовности к спринту | Готовая задача, Эпик | backend | `GetBacklogUseCase.execute` на `InMemoryBacklogQuery` | use case unit |
| backlog-filters: Признак готовности к спринту | Готовая задача, Задача без описания, Задача стала готовой | backend | `GET .../backlog` после `PATCH .../issues/:issueKey` | backend integration |
| backlog-filters: Панель фильтров бэклога | Значения фильтров, Типы и приоритеты | frontend | `BacklogFilterBar` внутри `BacklogSection` | frontend component |
| backlog-filters: Панель фильтров бэклога | Viewer фильтрует бэклог | frontend, e2e | `BacklogSection` у Viewer; путь Глеба на странице бэклога | frontend component, e2e |
| backlog-filters: Значения внутри фильтра | Два типа, Любая из меток, Без исполнителя и конкретный исполнитель, Задачи эпика | frontend | `matchesBacklogFilter`; `BacklogSection` | frontend unit, frontend component |
| backlog-filters: Сочетание фильтров | Тип и приоритет, Фильтр и поиск | frontend | `matchesBacklogFilter`; `BacklogSection` | frontend unit, frontend component |
| backlog-filters: Сочетание фильтров | Фильтр и поиск | e2e | фильтр и поиск на странице бэклога | e2e |
| backlog-filters: Фильтр «Готово к спринту» | Только готовые задачи, Выключение переключателя | frontend, e2e | `matchesBacklogFilter`; `BacklogSection`; путь Анны с задачами, подготовленными через API | frontend unit, frontend component, e2e |
| backlog-filters: Поиск по названию и ключу | Поиск по слову из названия, Поиск по ключу, Очистка поиска | frontend | `matchesBacklogFilter`; `BacklogSection` | frontend unit, frontend component |
| backlog-filters: Пустой результат и сброс фильтров | Ни одна задача не подходит, Сброс всех фильтров, Без активных фильтров | frontend | `BacklogSection` | frontend component |
| backlog-filters: Фильтры в адресе страницы | Перезагрузка страницы, Ссылка с фильтрами, Неизвестное значение в адресе | frontend | `readBacklogFilter`, `writeBacklogFilter`, `knownValues`; `ProjectBacklogPage` по адресу с параметрами | frontend unit, frontend component |
| backlog-filters: Фильтры в адресе страницы | Открытие и закрытие карточки | frontend | `ProjectBacklogPage` | frontend component |
| backlog-filters: Фильтры в адресе страницы | Перезагрузка страницы, Открытие и закрытие карточки | e2e | путь Анны на странице бэклога | e2e |
| backlog-filters: Перестановка в отфильтрованном списке | Alt+↑ через скрытую задачу, Первая видимая строка, Объявление позиции среди видимых строк, Viewer при фильтре | frontend | `BacklogSection` с MSW-хелпером `issueIsMoved` | frontend component |
| backlog-filters: Перестановка в отфильтрованном списке | Alt+↑ через скрытую задачу | e2e | путь Анны с перезагрузкой | e2e |
| backlog-filters: Фильтр после изменения задачи | Смена исполнителя в карточке | frontend | `ProjectBacklogPage` с открытой карточкой | frontend component |
| backlog-filters: Фильтр после изменения задачи | Создание задачи при фильтре | frontend | `BacklogSection` | frontend component |

Сценарий «Ссылка с фильтрами» проверяется компонентным тестом страницы, отрендеренной по адресу с параметрами, а не отдельным e2e с двумя пользователями: открытие адреса другим пользователем ничем не отличается от перезагрузки, которую e2e уже проверяет.

## Risks / Trade-offs

- [Бэклог грузится целиком, и фильтры не уменьшают ответ] → Это осознанный выбор координатора (вопрос 1). Ответ уже содержал все задачи, новые поля добавляют несколько идентификаторов на строку. Когда бэклог потребует пагинации, фильтры переедут в параметры запроса, а модель `BacklogFilter` станет их источником.
- [Документ описания из одного пустого абзаца, сохранённый напрямую через API, считается описанием] → Интерфейс сохраняет пустой редактор как `null`, поэтому через UI так не бывает. Правило «непустое описание» по тексту документа можно добавить в `isReadyForSprint` вместе с индикатором BKL-06.
- [Перестановка при фильтре ставит задачу в начало всего бэклога, когда она становится первой видимой] → Это прямое следствие правила «после видимой строки выше» и закреплено сценарием «Первая видимая строка». Пользователь видит результат после сброса фильтров.
- [Созданная при фильтре задача сразу скрывается] → Заголовок показывает рост общего числа, а поле создания остаётся открытым. Если на ревью это окажется неудобным, задачу можно временно закреплять в списке до смены фильтра.
- [Строка, изменённая в карточке, исчезает только после ответа сервера] → Задержка равна одному запросу, а инвалидация бэклога уже есть.
- [Плюрализация «из N задач» отличается от `totals`] → Ключ `totalsFiltered` получает свои формы `_one`, `_few`, `_many` и `_other`, и компонентный тест проверяет «2 из 5 задач».

## Migration Plan

Миграций базы нет. Контракты собираются первыми, затем бэкенд и фронтенд переходят на `BacklogIssue`. Откат сводится к откату коммитов изменения.

## Decisions from the night run

| # | Вопрос | Ответ | Кто решил |
| --- | --- | --- | --- |
| 1 | Где применяются фильтры и поиск: на клиенте по загруженному бэклогу или на сервере через параметры запроса? | На клиенте. Элемент бэклога получает `assigneeId`, `epicId`, `labelIds` и признак `ready`, вычисленный сервером, а браузер фильтрует загруженный список. NFR-PERF-01 это не затрагивает. | Координатор (consistent) |
| 2 | Что показывает заголовок секции при активном фильтре или поиске? | Число и сумму SP видимых задач и общее число задач, например «2 из 5 задач · 8 SP»; без фильтров заголовок прежний. | Координатор (needs-review) |
| 3 | Можно ли ранжировать задачи при активном фильтре? | Да, относительно видимых соседей: после видимой строки выше или в начало бэклога для первой видимой строки; скрытые задачи сохраняют ранги, бэкенд не меняется. | Координатор (needs-review) |
| 4 | Где хранятся фильтры и текст поиска? | В параметрах адреса страницы бэклога; сохраняются при открытии и закрытии карточки, не переносятся при уходе со страницы. | Координатор (needs-review) |
| 5 | Как сочетаются фильтры? | Множественный выбор, «или» внутри фильтра, «и» между фильтрами и поиском; есть «Без исполнителя» и «Без эпика»; метка подходит по любой из выбранных; «Готово к спринту» показывает только готовые задачи, эпик никогда не готов. | Координатор (needs-review) |
| 6 | Как определить, что у задачи есть описание? | `description IS NOT NULL`: интерфейс сохраняет пустой редактор как `null`. | Собственное допущение |
| 7 | Учитывать ли отметку критериев приёмки в DoR? | Нет, достаточно хотя бы одного критерия, отмеченного или нет, как в BKL-06. | Собственное допущение |
| 8 | Как ищет поиск? | Вхождение текста без учёта регистра в название или ключ после обрезки пробелов, без `Enter`; «tkt-1» находит и `TKT-1`, и `TKT-12`. | Собственное допущение |
| 9 | Показывать ли сам эпик при фильтре по эпику? | Нет, фильтр показывает задачи эпика; у эпика нет эпика, поэтому он попадает только под «Без эпика». | Собственное допущение |
| 10 | Кого предлагает фильтр «Исполнитель»? | Lead и Member проекта, как выбор исполнителя в карточке, и «Без исполнителя»; Viewer не может быть исполнителем. | Собственное допущение |
| 11 | Что делать с созданной при фильтре задачей, которая не подходит под фильтр? | Не показывать в списке, но учитывать в общем числе заголовка. | Собственное допущение |
| 12 | Писать ли изменения фильтра в историю браузера? | Нет, адрес меняется с `replace`, кнопка «Назад» уходит со страницы. | Собственное допущение |
| 13 | Показывать ли исполнителя, эпик и метки в строке бэклога? | Нет, строка не меняется; это вне BKL-04 и держит изменение в размере M. | Собственное допущение |
| 14 | Нужен ли отдельный e2e на открытие ссылки с фильтрами другим пользователем? | Нет, это покрывают e2e с перезагрузкой и компонентный тест страницы по адресу с параметрами. | Собственное допущение |
