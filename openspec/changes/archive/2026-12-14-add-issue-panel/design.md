# Design

## Context

Мотивация описана в proposal.md, требования описаны в `specs/`. Здесь собрано только то, что определяет подход.

- Контекст `issues` (`apps/backend/src/modules/issues/`) содержит агрегат `Issue` с полями `type`, `title`, `status`, `priority`, `storyPoints`, `reporterId` и `rank`, value objects `IssueTitle`, `StoryPoints` и `BacklogRank`, read model `BacklogQuery` и `IssuesController` с маршрутами `POST .../issues`, `GET .../backlog` и `PUT .../issues/:issueId/backlog-position`. Методов изменения полей, кроме `moveTo(rank)`, у агрегата нет. Таблица `issues` не имеет столбцов описания, критериев, исполнителя и эпика, а таблиц меток нет.
- Контекст `projects` экспортирует только `ResolveProjectAccessUseCase`. Участник проекта хранит `membershipId`, а не `userId`, и `userId` даёт порт `OrganizationMemberDirectory.listActive`. Роль меняет `ChangeProjectMemberUseCase`, удаляет из проекта `RemoveProjectMemberUseCase`, а ушедших из организации снимает `RemoveDepartedMembersUseCase` через реестр `MemberDepartureHandlers` контекста `organizations`. Событие ухода `MemberDeparture` несёт только `organizationId` и `membershipIds`.
- Правила `apps/backend/CLAUDE.md` запрещают контексту читать таблицы другого контекста и таблицу `users` вне `auth` и `profile`. Имя и аватар пользователя читаются через `createUserDirectory(prisma)` из `src/auth/user-directory.ts` за собственным портом контекста.
- Фронтенд: маршрут `p/:projectKey` содержит `backlog` и `settings`, а `ProjectBacklogPage` рендерит `BacklogSection`. Виджет `backlog-section` уже держит roving focus по строкам (`lib/use-row-focus.ts`), ручки dnd-kit и `Alt+↑/↓`, а строка `BacklogIssueRow` из `entities/issue` принимает `ref`, `tabIndex` и обработчики. В `shared/ui` есть `sheet.tsx` (Radix Dialog), `command.tsx` (cmdk), `popover.tsx`, `checkbox.tsx` и `select.tsx`. `entities/project` экспортирует `projectMembersQuery`. Редактора rich text в проекте нет.
- E2E: фикстуры `createProject`, `addProjectMember` и `createIssue` уже есть, `tests/tenant-isolation.spec.ts` проверяет маршруты задач другой организации, а `tests/responsive.spec.ts` обходит бэклог на 390, 768 и 1280 px.

## Goals / Non-Goals

**Goals:**

- Одно правило применения изменений к задаче живёт в агрегате: запрос несёт любое подмножество полей, агрегат применяет их и проверяет правила эпика для итогового состояния.
- Изменения разных полей одной задачи не теряют друг друга, а проверки эпика и исполнителя не обходятся гонками.
- Исполнитель всегда является участником проекта с ролью Lead или Member: назначение проверяется при записи, а потеря права снимает назначение в той же транзакции.
- Описание никогда не хранится и не выводится как HTML, поэтому XSS через описание невозможен по построению (NFR-SEC-06).
- Обёртка редактора rich text лежит в `shared/ui`, и `add-issue-comments` переиспользует её без изменений.

**Non-Goals:**

- Управление метками (переименование, цвет, удаление) и раздел меток в настройках проекта (решение 2 ниже).
- Столбцы `sprint_id`, `status_changed_at`, `completed_at`, `is_blocked` и `deleted_at`. Спринт карточки в M2 всегда пустой, а время смены статуса и завершения появятся в M3 вместе с доской и burndown.
- Вкладки комментариев и истории, подзадачи, блокировка и удаление задачи. Панель не содержит вкладок, а следующие изменения добавят их под разделом критериев.
- Исполнитель и метки в строке бэклога, обновление открытой карточки у других клиентов в реальном времени и обнаружение конфликтов правки одного поля.
- Перестановка и переход по задачам внутри панели (`J`/`K`), копирование ссылки на задачу и глобальные хоткеи раздела 14.4.

## Decisions

### D1. Слои и границы контекстов

Бэкенд:

```
modules/issues/
├── domain/
│   ├── issue.ts                    # + description, acceptanceCriteria, assigneeId, epicId, labelIds; apply(changes, context)
│   ├── issue-changes.ts            # IssueChanges: необязательные поля изменения
│   ├── issue-description.ts        # value object: непрозрачный документ и предел размера
│   ├── acceptance-criteria.ts      # value object: список AcceptanceCriterion { text, done }
│   ├── issue-labels.ts             # value object: набор до 10 идентификаторов меток без повторов
│   ├── issue-ref.ts                # value object адреса: UUID или {projectKey}-{number}
│   ├── label.ts, label-name.ts, label-colors.ts
│   └── issues.errors.ts            # + EpicCannotHaveEpicError, EpicHasChildrenError, EpicNotFoundError,
│                                   #   AssigneeNotEligibleError, LabelNotFoundError, LabelNameTakenError
├── application/
│   ├── ports/issue.repository.ts   # + findByRefForUpdate, findEpicForShare, hasChildren, save, releaseAssignees
│   ├── ports/issue-detail.query.ts # read model карточки (D5)
│   ├── ports/label.repository.ts
│   ├── ports/assignee-policy.ts    # isEligible(organizationId, projectId, userId)
│   ├── ports/issue-user-directory.ts
│   └── use-cases/get-issue, update-issue, list-labels, create-label, release-assignees
├── infrastructure/                 # Prisma-адаптеры, ProjectsAssigneePolicy, AuthIssueUserDirectory
└── presentation/issues.controller.ts (+ GET/PATCH issues/:issueRef), labels.controller.ts
```

- Метки живут в контексте `issues`, потому что существуют только ради задач проекта, а фильтры `add-backlog-filters` читают их там же.
- Проверку исполнителя даёт контекст `projects`: он экспортирует `CheckProjectAssigneeUseCase`, а адаптер `ProjectsAssigneePolicy` в `issues/infrastructure` вызывает его. Так `issues` не читает таблицу `project_members`.
- Снятие исполнителя приходит в `issues` через два реестра обработчиков (D7). Направление зависимостей `issues → projects → organizations` сохраняется, цикла нет.
- Имена автора и исполнителя `issues` читает через свой порт `IssueUserDirectory` с адаптером над `createUserDirectory(prisma)`, как это делает `organizations`.

Фронтенд (FSD):

| Слой | Слайс | Что добавляется |
| --- | --- | --- |
| `shared/ui` | `rich-text` | `RichTextEditor`, `RichTextView`, `richTextExtensions` на Tiptap (D8) |
| `entities` | `issue` | `issueDetailQuery`, `issueKeys.detail`, подписи статусов и приоритетов, `IssueStatusIcon` |
| `entities` | `label` | `projectLabelsQuery`, `labelKeys`, `LabelChip`, токены цветов меток |
| `features` | `edit-issue` | `useUpdateIssueMutation`, поля-списки, выбор исполнителя, эпика и меток с созданием метки, редакторы названия, описания и критериев |
| `widgets` | `issue-panel` | панель: шапка, свойства, разделы, загрузка, ошибка, «Задача не найдена» |
| `widgets` | `backlog-section` | открытие строки кликом и `Enter`, отметка текущей строки, фокус после закрытия |
| `pages` | `project-backlog` | рендерит секцию и панель при параметре `issueKey` |
| `app` | `routes.tsx` | маршрут `issues/:issueKey` внутри `p/:projectKey` на ту же страницу |

### D2. Агрегат `Issue`: изменения и правила эпика

```ts
interface IssueChanges {
  title?: IssueTitle; description?: IssueDescription | null; acceptanceCriteria?: AcceptanceCriteria;
  type?: IssueTypes; status?: IssueStatuses; priority?: IssuePriorities; storyPoints?: StoryPoints | null;
  assigneeId?: string | null; epic?: EpicRef | null; labels?: IssueLabels;
}
interface EpicRef { id: string; type: IssueTypes }      // эпик, найденный use case'ом в том же проекте

class Issue {
  /**
   * @throws EpicNotFoundError when epic.type is not epic
   * @throws EpicCannotBeEstimatedError, EpicCannotHaveEpicError for the final state
   * @throws EpicHasChildrenError when an epic with children changes its type
   */
  apply(changes: IssueChanges, context: { hasChildren: boolean }): void
}
```

- `apply` копирует состояние, применяет все переданные поля и только затем проверяет правила. Поэтому запрос «тип `epic` и пустая оценка» проходит, а «тип `epic`» у задачи с оценкой даёт `EPIC_CANNOT_BE_ESTIMATED` (спека `issues`, «Правила эпика при изменении»). При ошибке состояние агрегата не меняется.
- `Issue.create` получает пустое описание, пустой список критериев, пустой набор меток и пустые исполнителя и эпика, поэтому создание задачи не меняется.
- Ссылка задачи на саму себя как на эпик невозможна: эпиком может быть только эпик, а эпик не может иметь эпика.
- Число дочерних задач агрегат не знает, поэтому use case передаёт `hasChildren` только при смене типа эпика.

### D3. Value objects полей

- `IssueDescription.of(doc)` хранит документ как непрозрачный JSON и проверяет только размер `JSON.stringify(doc)` в UTF-8 не больше 65 536 байт. Белый список узлов и ссылок проверяет схема контракта (D6) на границе HTTP, потому что домен не импортирует `@takt/contracts`. Пустой документ редактора (один пустой абзац) клиент передаёт как `null`.
- `AcceptanceCriteria.of(items)` обрезает текст пунктов, требует от 1 до 500 символов и не больше 50 пунктов. Пункт не имеет идентификатора, как `[{text, done}]` в разделе 8 PRD, а порядок пунктов задаётся порядком массива.
- `IssueLabels.of(ids)` убирает повторы и требует не больше 10 меток.
- `IssueRef.parse(raw, projectKey)` возвращает `{ id }` для UUID или `{ number }` для строки `{projectKey}-{N}` с `N ≥ 1` и бросает `IssueNotFoundError` для любой другой строки. Префикс сравнивается с ключом проекта из адреса без учёта регистра.
- `LabelName.of(raw)` обрезает пробелы и требует от 1 до 30 символов, а `key` равен названию в нижнем регистре. `LabelColors.forOrdinal(n)` возвращает цвет `n mod 8` из палитры `violet`, `green`, `blue`, `amber`, `red`, `teal`, `pink`, `slate`. В базе хранится имя цвета, а значения цветов для светлой и тёмной темы задают токены фронтенда.

### D4. Изменение задачи: порядок блокировок

`UpdateIssueUseCase.execute({ organizationId, projectId, projectKey, ref, changes })` выполняется в `UnitOfWork.run`:

1. Если передан непустой `assigneeId`, `AssigneePolicy.isEligible` проверяет его. Адаптер вызывает `CheckProjectAssigneeUseCase`, который берёт `FOR SHARE` на строку проекта и ищет явного участника с ролью Lead или Member и активным членством с этим `userId`. Отказ даёт `AssigneeNotEligibleError`.
2. `findByRefForUpdate(projectId, ref)` блокирует строку задачи, иначе `IssueNotFoundError`.
3. Если передан непустой `epicId`, `findEpicForShare(projectId, epicId)` блокирует строку эпика `FOR SHARE`. Отсутствие задачи в проекте даёт `EpicNotFoundError`.
4. Если переданы метки, `LabelRepository.countInProject(projectId, ids)` должен вернуть число всех переданных меток, иначе `LabelNotFoundError`.
5. Если задача является эпиком и тип меняется, `hasChildren(issue.id)` считает задачи с этим эпиком.
6. `issue.apply(changes, { hasChildren })` и `save(issue)`.

- Строка проекта блокируется раньше строки задачи. Снятие участника (D7) тоже берёт сначала строку проекта (`findByKeyForUpdate`), а затем меняет строки задач, поэтому взаимной блокировки нет, а назначение, проверенное до снятия участника, будет снято его транзакцией после ожидания.
- Связывание с эпиком берёт `FOR SHARE` на эпик, а смена типа эпика держит `FOR UPDATE` на нём же. Поэтому эпик не может потерять тип, пока к нему привязывают задачу, и `EPIC_HAS_CHILDREN` не обходится гонкой.
- `save` записывает только столбцы, которые изменились, а `apply` работает поверх заблокированного свежего состояния. Поэтому изменения разных полей не теряются, а для одного поля побеждает последнее (решение 5).
- Ответ `PATCH` строится `GetIssueUseCase` после фиксации, чтобы вернуть тот же вид, что и `GET`.

### D5. Чтение карточки

Порт `IssueDetailQuery.find(projectId, ref)` возвращает `IssueDetailView` с полями задачи, `epic { id, number, title } | null`, метками `{ id, name, color }[]` в порядке названия и идентификаторами автора и исполнителя. `GetIssueUseCase` добавляет имена и аватары из `IssueUserDirectory` и бросает `IssueNotFoundError`, если задачи нет. Пользователь, удаливший аккаунт, не находится в справочнике, и автор тогда равен `null`, а интерфейс показывает «Удалённый пользователь». Исполнителем такой пользователь быть не может, потому что удаление аккаунта снимает назначения (D7).

### D6. HTTP API и контракты

| Маршрут | Право | Тело | Ответ | Ошибки |
| --- | --- | --- | --- | --- |
| `GET /api/organizations/:orgId/projects/:projectKey/issues/:issueRef` | `view` | — | `200`, `issueDetailSchema` | `404 ORGANIZATION_NOT_FOUND`, `404 PROJECT_NOT_FOUND`, `404 ISSUE_NOT_FOUND` |
| `PATCH /api/organizations/:orgId/projects/:projectKey/issues/:issueRef` | `edit_issues` | `updateIssueRequestSchema` | `200`, `issueDetailSchema` | `400`, `400 EPIC_CANNOT_BE_ESTIMATED`, `400 EPIC_CANNOT_HAVE_EPIC`, `400 EPIC_NOT_FOUND`, `400 ASSIGNEE_NOT_ELIGIBLE`, `400 LABEL_NOT_FOUND`, `403 FORBIDDEN_PROJECT_ROLE`, `404 …`, `409 EPIC_HAS_CHILDREN` |
| `GET /api/organizations/:orgId/projects/:projectKey/labels` | `view` | — | `200`, `labelsResponseSchema` | `404 ORGANIZATION_NOT_FOUND`, `404 PROJECT_NOT_FOUND` |
| `POST /api/organizations/:orgId/projects/:projectKey/labels` | `edit_issues` | `createLabelRequestSchema` | `201`, `labelSchema` | `400`, `403 FORBIDDEN_PROJECT_ROLE`, `404 …`, `409 LABEL_NAME_TAKEN` |

`:issueRef` принимает UUID или ключ (D3), поэтому один адрес служит и прямой ссылке фронтенда, и запросу по UUID из US-03. Guard проверяет организацию, проект и право раньше поиска задачи.

Контракты в `packages/contracts/src/issues/`:

```ts
// rich-text.ts — общая схема для описания задачи и будущих комментариев
RICH_TEXT_MAX_BYTES = 65_536
richTextDocSchema   // { type: 'doc', content: BlockNode[] }, рекурсивные узлы через геттеры Zod 4
// блоки: paragraph, heading (attrs.level 1..3), bulletList, orderedList (attrs.start), listItem,
//        taskList, taskItem (attrs.checked), blockquote, codeBlock (attrs.language: string | null),
//        horizontalRule; строчные: text (marks), hardBreak
// отметки: bold, italic, underline, strike, code, link (attrs.href: http/https/mailto, target, rel, class)
// strictObject на каждом узле, refine по размеру JSON в UTF-8

// issues.ts
acceptanceCriterionSchema = z.strictObject({ text: z.string().trim().min(1).max(500), done: z.boolean() })
issueUserSchema   = z.object({ userId: z.string(), name: z.string(), avatarUrl: z.string().nullable() })
issueEpicSchema   = z.object({ id: z.uuid(), key: z.string(), title: z.string() })
issueDetailSchema = issueSummarySchema.extend({
  description: richTextDocSchema.nullable(), acceptanceCriteria: z.array(acceptanceCriterionSchema),
  assignee: issueUserSchema.nullable(), reporter: issueUserSchema.nullable(), epic: issueEpicSchema.nullable(),
  labels: z.array(labelSchema), sprint: z.null(), createdAt: z.string(), updatedAt: z.string() })
updateIssueRequestSchema = z.strictObject({ title?, description?: doc | null, acceptanceCriteria?: max 50,
  type?, status?, priority?, storyPoints?: nullable, assigneeId?: uuid | null, epicId?: uuid | null,
  labelIds?: uuid[] max 10 }).refine(хотя бы одно поле)

// labels.ts
LABEL_COLORS = ['violet', 'green', 'blue', 'amber', 'red', 'teal', 'pink', 'slate']
labelSchema = z.object({ id: z.uuid(), name: z.string(), color: z.enum(LABEL_COLORS) })
createLabelRequestSchema = z.strictObject({ name: z.string().trim().min(1).max(30) })
labelsResponseSchema = z.array(labelSchema)

ISSUE_ERROR_CODES += EPIC_CANNOT_HAVE_EPIC, EPIC_HAS_CHILDREN, EPIC_NOT_FOUND,
                     ASSIGNEE_NOT_ELIGIBLE, LABEL_NOT_FOUND, LABEL_NAME_TAKEN
```

- `sprint: z.null()` фиксирует, что в M2 спринта нет. M3 расширит поле до `sprintRefSchema.nullable()`, и это расширение не ломает клиентов M2.
- Переименований и удалений схем нет. `issueSummarySchema` и ответ бэклога не меняются.
- `strictObject` на узлах документа отклоняет неизвестные атрибуты, поэтому в документ нельзя протащить `style`, `onclick` или HTML-строку.

### D7. Снятие исполнителя

- **Уход из организации.** `MemberDeparture` получает поле `userIds`, которое заполняют `RemoveMemberUseCase`, `LeaveOrganizationUseCase` и `DepartAllOrganizationsUseCase`. `IssuesModule` регистрирует в `MemberDepartureHandlers` обработчик, который вызывает `ReleaseAssigneesUseCase` для всех задач организации с этими исполнителями. Задачи других организаций не затрагиваются, потому что запрос ограничен `organization_id`.
- **Удаление из проекта и понижение до Viewer.** Контекст `projects` вводит реестр `ProjectMemberExitHandlers` по образцу `MemberDepartureHandlers` с событием `{ organizationId, projectId, userIds }`. `RemoveProjectMemberUseCase` и `ChangeProjectMemberUseCase` (только при новой роли Viewer) находят `userId` через `OrganizationMemberDirectory` и вызывают `notify` внутри своего `unitOfWork.run`. `IssuesModule` регистрирует обработчик, который снимает исполнителя с задач этого проекта.
- `RemoveDepartedMembersUseCase` не уведомляет `ProjectMemberExitHandlers`, потому что обработчик ухода из организации уже снимает назначения во всех проектах.
- `releaseAssignees` выполняет один `UPDATE issues SET assignee_id = NULL WHERE organization_id = $1 [AND project_id = $2] AND assignee_id = ANY($3)`.
- Альтернатива с хранением `membershipId` исполнителя отклонена: раздел 8 PRD задаёт `assignee_id → USER`, а `add-global-search` и «Мои задачи» ищут задачи по пользователю.

### D8. Rich text на Tiptap

- Зависимости фронтенда: `@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit` и `@tiptap/extension-list` (TaskList и TaskItem) версии 3. `richTextExtensions` настраивает StarterKit с заголовками уровней 1–3, Link с `protocols` и `isAllowedUri`, разрешающими только `http`, `https` и `mailto`, `openOnClick: false` в редакторе и `target="_blank"` с `rel="noopener noreferrer nofollow"`, и TaskList с вложенным TaskItem. Набор расширений совпадает с белым списком контракта (D6), и тест `shared/ui/rich-text` проверяет, что документ после каждой кнопки панели проходит `richTextDocSchema`.
- `RichTextView` показывает документ редактором Tiptap с `editable: false`, а не через `generateHTML` и `dangerouslySetInnerHTML`. Отметки чек-листа в режиме чтения выключены.
- `RichTextEditor` содержит панель кнопок «Заголовок», «Жирный», «Курсив», «Код», «Блок кода», «Маркированный список», «Нумерованный список», «Чек-лист» и «Ссылка». Ссылка задаётся в поповере с полем адреса, а адрес без схемы получает `https://`.
- Альтернативы Markdown и Lexical отклонены координатором (решение 4).

### D9. Панель, маршрут и фокус

- Маршрут `issues/:issueKey` рендерит `ProjectBacklogPage`, поэтому бэклог под панелью тот же компонент с тем же кэшем, и переход между `/backlog` и `/issues/:key` не перезагружает список.
- `IssuePanel` построен на `Sheet` с `modal={false}` и без оверлея: бэклог остаётся доступен, и клик по другой строке переключает карточку. `onInteractOutside` не закрывает панель, а `onEscapeKeyDown` вызывает `onClose`. Редакторы и списки выбора внутри панели останавливают всплытие `Esc`, поэтому `Esc` закрывает сначала их. Ширина задаётся классами `w-full md:w-[560px]`, а содержимое прокручивается внутри панели.
- При открытии фокус ставится на заголовок задачи (`h2` с `tabIndex={-1}`). `onClose` страницы переходит на `../backlog` и передаёт `focusIssueKey` в `BacklogSection`, который ставит фокус на строку с этим ключом через `use-row-focus`, если строка есть.
- `BacklogSection` получает `openIssueKey` и `onOpenIssue(key)`. Строка открывается кликом (кроме кликов внутри ручки «Переместить») и `Enter` в обработчике клавиш списка рядом с `↑/↓` и `Alt+↑/↓`. У строки открытой задачи стоит `aria-current="true"` и фон `bg-accent`.
- Ответ `404` показывает «Задача не найдена», а другая ошибка показывает сообщение с «Повторить». Ключ задачи в адресе берётся как есть, проверку формата выполняет сервер.

### D10. Сохранение полей на фронтенде

- `useUpdateIssueMutation(organizationId, projectKey, issueKey)` отправляет `PATCH` только изменённого поля. В `onMutate` он снимает снимки кэша карточки и бэклога, применяет изменение к обоим, а в `onError` возвращает снимки. Ответ сервера заменяет кэш карточки, а бэклог помечается устаревшим. Это то же устройство, что и оптимистичная перестановка `add-backlog-ranking`.
- Ошибка с кодом `EPIC_CANNOT_BE_ESTIMATED` показывает «Уберите оценку, чтобы сделать задачу эпиком», `EPIC_HAS_CHILDREN` показывает «Нельзя сменить тип эпика, у которого есть задачи», остальные ошибки показывают «Не удалось сохранить». Ответ `403` инвалидирует проект, чтобы интерфейс перешёл в режим чтения, а `404` инвалидирует карточку.
- Поля-списки построены на `Popover` и `Command` из `shared/ui`: статус, приоритет, тип и оценка без поиска, исполнитель, эпик и метки с поиском. Кандидаты в исполнители берутся из `projectMembersQuery` с ролями `lead` и `member`, а эпики берутся из кэша бэклога по типу `epic`, поэтому новые маршруты чтения не нужны.
- Выбор метки отмечает метки галочками и сохраняет полный список `labelIds` после каждой отметки. Пункт «Создать метку «X»» показывается, когда введённое название после обрезки не совпадает без учёта регистра ни с одной меткой. Он вызывает `POST .../labels`, добавляет метку в кэш меток и затем сохраняет `labelIds`. Ответ `409 LABEL_NAME_TAKEN` перечитывает метки и выбирает существующую.
- Название, описание и текст критерия открывают встроенный редактор по клику или по `Enter` на элементе с ролью кнопки. `Ctrl+Enter` или `Cmd+Enter` сохраняет, `Esc` отменяет. Редактор закрывается после ответа сервера, а при ошибке остаётся открытым с введённым текстом.
- Критерий добавляется полем «Добавить критерий» и `Enter`, поле очищается и остаётся в фокусе. Отметка и удаление критерия сохраняют весь список сразу и оптимистично.

### D11. UX карточки

```
┌──────────────────────────────────────── 560px ┐
│ [▣] TKT-12                         [Закрыть ✕] │
│ Настроить CI в GitHub                          │  ← h2, клик открывает редактор
├────────────────────────────────────────────────┤
│ Статус       ○ In Progress ▾                   │
│ Приоритет    ↑ Высокий ▾                       │
│ Тип          ▣ Task ▾                          │
│ Оценка       3 ▾                               │
│ Исполнитель  (В) Вера ▾                        │
│ Эпик         ⚡ TKT-2 Онбординг ▾               │
│ Метки        [backend] [срочно] ＋              │
│ Автор        (А) Анна                          │
│ Спринт       Не в спринте                      │
├────────────────────────────────────────────────┤
│ Описание                                       │
│  ## Контекст …                                 │
├────────────────────────────────────────────────┤
│ Критерии приёмки                               │
│  ☑ Сборка зелёная                         🗑    │
│  ☐ Есть тесты                             🗑    │
│  [ Добавить критерий            ]              │
└────────────────────────────────────────────────┘
```

- Раздел 14.3 PRD ставит свойства «справа», но в панели шириной 560 px две колонки сжали бы описание, поэтому свойства идут списком «название — значение» над описанием. Когда карточка получит полноэкранный вид, свойства можно перенести вправо без изменения спеки.
- Статусы показываются иконкой и текстом с цветами раздела 15.2 PRD (NFR-A11Y-03), подписи статусов совпадают с PRD («Backlog», «To Do», «In Progress», «Review», «Done»), а приоритеты подписаны «Срочный», «Высокий», «Средний» и «Низкий». Цвета меток задаются токенами `--label-<color>` для светлой и тёмной темы с контрастом текста чипа не ниже 4.5:1.
- У Viewer значения свойств являются текстом без стрелки `▾`, а чек-бокс критерия выключен (`disabled`).
- Тексты интерфейса добавляются в пространство имён `issue` словарей RU и EN.

### D12. Хранение

- Задача получает столбцы `description jsonb NULL`, `acceptance_criteria jsonb NOT NULL DEFAULT '[]'`, `assignee_id uuid NULL → users(id)` и `parent_id uuid NULL` с составным внешним ключом `(organization_id, parent_id) → issues(organization_id, id)`. Название `parent_id` взято из раздела 8 PRD, потому что подзадачи (ISS-02) используют тот же столбец, а в домене поле называется `epicId`. Индексы `(project_id, assignee_id)` и `(parent_id)`.
- Таблица `labels`: `id`, `organization_id`, `project_id`, `name varchar(30)`, `name_key varchar(30)`, `color`, `created_at`, уникальный индекс `(project_id, name_key)` и составной внешний ключ на проект. Нарушение уникальности адаптер переводит в `LabelNameTakenError`.
- Таблица `issue_labels`: `issue_id`, `label_id`, `organization_id`, первичный ключ `(issue_id, label_id)` и составные внешние ключи `(organization_id, issue_id)` и `(organization_id, label_id)` с `ON DELETE CASCADE`. Составные ключи не дают связать задачу с меткой другой организации даже при ошибке кода (правило 10 PRD).
- Метки и их цвет выдаются по порядку создания: `CreateLabelUseCase` считает метки проекта и берёт `LabelColors.forOrdinal(count)`. Две одновременные метки могут получить один цвет, и это допустимо.

### D13. Документы

`apps/backend/CLAUDE.md` дополняется описанием реестра `ProjectMemberExitHandlers`, поля `userIds` события ухода, правила порядка блокировок «проект → задача → эпик» и экспорта `CheckProjectAssigneeUseCase`. `apps/frontend/CLAUDE.md` дополняется правилом, что rich text выводится только через `RichTextView`.

## Risks / Trade-offs

- [Изменение больше размера M: 36 задач в 11 группах] → Скоуп ограничен полями ISS-03 и панелью ISS-04, а управление метками, история, комментарии и спринт вынесены. Группы независимы внутри своего workspace, поэтому реализацию можно остановить после любой группы бэкенда без поломки `main`.
- [Tiptap и ProseMirror опираются на API раскладки, которых нет в jsdom] → `src/test/setup.ts` подменяет `Range.getClientRects`, `getBoundingClientRect` и `document.elementFromPoint`. Форматирование через панель кнопок проверяется компонентными тестами, а ввод с клавиатуры проверяет e2e в Chromium.
- [Описание с белым списком в контракте и пределом размера в домене проверяется в двух местах] → Белый список является форматом обмена, а размер является правилом хранения. Тест контракта и тест `IssueDescription` проверяют одно и то же число `RICH_TEXT_MAX_BYTES`, которое домен дублирует константой, потому что не импортирует контракты.
- [Правка одного поля двумя людьми молча перезаписывает текст] → Принято координатором (решение 5). Изменения других полей не теряются, а `add-issue-history` покажет, кто что изменил.
- [Событие ухода из организации меняет форму `MemberDeparture`] → Поле добавляется, а не переименовывается. Единственный существующий обработчик `RemoveDepartedMembersUseCase` его не читает, а тесты трёх use case'ов ухода дополняются проверкой `userIds`.
- [Кэш эпиков берётся из бэклога] → В M2 бэклог содержит все задачи проекта, поэтому список эпиков полный. Когда M3 уберёт задачи спринтов из секции бэклога, список эпиков всё равно будет полным, потому что эпик не может быть в спринте (правило 13 PRD).

## Migration Plan

1. Миграция Prisma добавляет столбцы задачи со значениями по умолчанию и таблицы меток. Существующие задачи получают пустые описание, критерии, исполнителя и эпик, поэтому заполнение данных не нужно.
2. Откат выполняется обратной миграцией: столбцы и таблицы удаляются, а бэклог, создание и перестановка задач продолжают работать.
3. Dev-база получает миграцию через `pnpm --filter @takt/backend db:deploy`.

## Test seams

Уровни: «контракты» (тест схемы в `@takt/contracts`), «domain unit» (агрегат или value object без моков), «use case unit» (use case на fake-адаптерах из `testing/`), «backend integration» (supertest через `createTestApp()` или адаптер на PostgreSQL в Testcontainers), «frontend unit» (чистая функция модели в Vitest), «frontend component» (Testing Library и MSW через `renderWithProviders`), «e2e» (Playwright).

| Требование | Сценарии | Workspace | Публичный интерфейс | Уровень |
| --- | --- | --- | --- | --- |
| issues: Описание задачи | все сценарии (формат и размер) | contracts | `richTextDocSchema.safeParse` | контракты |
| issues: Изменение полей задачи, Критерии приёмки, Название, статус, приоритет и оценка при изменении, Метки задачи | Пустой запрос, Только для чтения, Недопустимый критерий, Недопустимое название, Оценка, статус и приоритет вне списка | contracts | `updateIssueRequestSchema.safeParse` | контракты |
| issues: Чтение задачи | Новая задача (форма ответа) | contracts | `issueDetailSchema.safeParse` | контракты |
| issue-labels: Создание метки | Недопустимое название | contracts | `createLabelRequestSchema.safeParse`, `labelSchema.safeParse` | контракты |
| issues: Правила эпика при изменении | все сценарии | backend | `Issue.apply` | domain unit |
| issues: Название, статус, приоритет и оценка при изменении | Новое название, Любой статус, Снятие оценки | backend | `Issue.apply` | domain unit |
| issues: Описание задачи, Критерии приёмки, Метки задачи | Слишком большое описание, Очистка описания, Два критерия, Недопустимый критерий | backend | `IssueDescription.of`, `AcceptanceCriteria.of`, `IssueLabels.of` | domain unit |
| issues: Адрес задачи по ключу или UUID | Строка не является ключом или UUID | backend | `IssueRef.parse` | domain unit |
| issue-labels: Создание метки | Первая метка, Цвета по кругу, Недопустимое название | backend | `Label.create`, `LabelName.of`, `LabelColors.forOrdinal` | domain unit |
| issues: Изменение полей задачи, Эпик задачи, Исполнитель задачи, Метки задачи, Правила эпика при изменении | Смена приоритета, Эпиком указана не эпик, Эпик другого проекта, Viewer исполнителем, Метка другого проекта, Эпик с дочерними задачами меняет тип | backend | `UpdateIssueUseCase` на in-memory адаптерах и fake `AssigneePolicy` | use case unit |
| issues: Исполнитель теряет право | все сценарии | backend | `ReleaseAssigneesUseCase`; `RemoveProjectMemberUseCase` и `ChangeProjectMemberUseCase` с записывающим `ProjectMemberExitHandlers` | use case unit |
| issues: Исполнитель задачи | Owner вне проекта исполнителем, Viewer исполнителем | backend | `CheckProjectAssigneeUseCase` на in-memory адаптерах | use case unit |
| issues: Изменение полей задачи | Одновременные изменения разных полей | backend | `UpdateIssueUseCase` в двух параллельных `UnitOfWork.run` на Prisma-адаптерах | backend integration |
| issues: Чтение задачи, Адрес задачи по ключу или UUID | все сценарии | backend | `GET /api/organizations/:orgId/projects/:projectKey/issues/:issueRef` | backend integration |
| issues: Изменение полей задачи, Название, статус, приоритет и оценка при изменении, Описание задачи, Критерии приёмки, Правила эпика при изменении, Эпик задачи, Исполнитель задачи, Метки задачи | все сценарии | backend | `PATCH .../issues/:issueRef`, затем `GET` | backend integration |
| issues: Право изменять задачи | все сценарии | backend | `PATCH .../issues/:issueRef` от Member, Owner вне проекта, неявного и явного Viewer | backend integration |
| issues: Исполнитель теряет право | все сценарии | backend | `DELETE` и `PATCH .../members/:membershipId`, выход из организации, затем `GET .../issues/:issueRef` | backend integration |
| issues: Прямой запрос задачи другой организации | все сценарии | backend | `GET` и `PATCH .../issues/:issueRef` в `tenant-isolation.int-spec.ts` и через адрес «Acme» | backend integration |
| issue-labels: все требования | все сценарии | backend | `GET` и `POST .../labels` | backend integration |
| issue-labels: Изоляция меток | Метки чужой организации | backend | `GET` и `POST .../labels` в `tenant-isolation.int-spec.ts` | backend integration |
| issue-panel: Правка описания | Описание с форматированием, Ссылка в описании | frontend | `RichTextEditor` и `RichTextView` из `shared/ui/rich-text` | frontend component |
| issue-panel: Карточка по прямой ссылке, Задача не найдена, Закрытие карточки, Ширина панели | все сценарии | frontend | `ProjectBacklogPage` по адресу `/o/acme/p/TKT/issues/:key` через `renderWithProviders` | frontend component |
| issue-panel: Открытие карточки из бэклога, Закрытие карточки | все сценарии | frontend | `ProjectBacklogPage` с кликами и клавишами по строкам `BacklogSection` | frontend component |
| issue-panel: Состав карточки, Карточка у Viewer | все сценарии | frontend | `IssuePanel` с правами Lead и Viewer | frontend component |
| issue-panel: Правка свойств из списков, Откат при ошибке сохранения | все сценарии | frontend | `IssuePanel` и `BacklogSection` на одной странице с ответами MSW `200`, `400` с кодом и `500` | frontend component |
| issue-panel: Выбор исполнителя, Выбор эпика, Метки в карточке | все сценарии | frontend | `IssuePanel` с MSW участников проекта, бэклога и меток | frontend component |
| issue-panel: Метки в карточке | Существующая метка | frontend | `labelCreationOffer(query, labels)` | frontend unit |
| issue-panel: Правка названия, Правка описания, Критерии приёмки чек-листом | все сценарии | frontend | `IssuePanel` с правом `edit_issues` | frontend component |
| issue-panel: Открытие карточки из бэклога, Карточка по прямой ссылке, Состав карточки, Правка свойств из списков | Клик по строке, Открытие ссылки, Карточка новой задачи, Смена статуса и приоритета, Смена оценки обновляет бэклог | e2e | Lead открывает задачу кликом, меняет статус, приоритет и оценку, видит строку и сумму, перезагружает прямую ссылку | e2e |
| issue-panel: Правка названия, Правка описания, Критерии приёмки чек-листом | Новое название, Описание с форматированием, Ссылка в описании, Добавление и отметка, Удаление критерия | e2e | Lead правит название, описание с заголовком, списком, чек-листом и ссылкой и критерии, затем перезагружает | e2e |
| issue-panel: Выбор исполнителя, Выбор эпика, Метки в карточке; issues: Исполнитель теряет право | Кандидаты в исполнители, Назначение эпика, Создание метки из карточки, Удаление из проекта | e2e | Lead назначает Веру, эпик и новую метку, затем убирает Веру из проекта через API и видит «Не назначено» | e2e |
| issue-panel: Открытие карточки из бэклога, Закрытие карточки, Задача не найдена | Enter на строке в фокусе, Esc возвращает к строке, Неизвестный ключ | e2e | Lead открывает задачу `Enter`, закрывает `Esc`, затем открывает неизвестный ключ | e2e |
| issue-panel: Карточка у Viewer; issues: Право изменять задачи | Неявный Viewer открывает карточку, Viewer меняет задачу | e2e | неявный Viewer видит карточку без элементов правки, а `PATCH` его сессией отвечает `403` | e2e |
| issues: Прямой запрос задачи другой организации; issue-labels: Изоляция меток | UUID задачи организации, где я не состою, UUID чужой задачи в адресе своей организации, Метки чужой организации | e2e | `tenant-isolation.spec.ts`: `GET` и `PATCH` задачи «Beta» по UUID и ключу и `GET .../labels` через API | e2e |
| issue-panel: Ширина панели | все сценарии | e2e | `responsive.spec.ts`: карточка на 390, 768 и 1280 px | e2e |

Сценарии без e2e (одновременные изменения, правила эпика, ошибки валидации полей, все варианты кандидатов в исполнители, понижение до Viewer, смена скрам-роли, уход из организации, цвета меток по кругу, повтор названия метки, откат при ошибке сервера, ошибка загрузки карточки, отмена правки) проверяются domain, integration и компонентными тестами. Гонку нельзя надёжно воспроизвести в браузере, ошибку сервера e2e не может вызвать без подмены бэкенда, а остальные сценарии являются вариантами одного маршрута или одного поля и не являются отдельными пользовательскими путями.

## Decisions from the night run

| # | Вопрос | Ответ | Кто решил |
| --- | --- | --- | --- |
| 1 | Как связаны панель из бэклога и прямая ссылка `/o/:orgSlug/p/:KEY/issues/:ISSUE`? | Один адрес: клик или `Enter` на строке переходит на `/issues/:ISSUE`, этот маршрут показывает бэклог и панель 560 px поверх него, `Esc` и «Закрыть» возвращают на `/backlog` и ставят фокус на строку; прямая ссылка показывает то же самое (класс consistent, D9). | координатор |
| 2 | Откуда берутся метки проекта, если сущности LABEL ещё нет? | Выбор меток в карточке перечисляет метки проекта и создаёт новую из введённого названия («Создать метку «X»»), цвет берётся из фиксированной палитры, создавать могут Lead и Member; переименование, смена цвета и удаление меток в M2 не входят. Ответ предварительный (needs-review): PRD описывает LABEL и её использование, но не управление метками (D3, D10, D12). | координатор |
| 3 | Кого можно назначить исполнителем и что происходит при потере права? | Только явных участников проекта с ролью Lead или Member; неявные Lead не предлагаются; остальные получают `400 ASSIGNEE_NOT_ELIGIBLE`; назначение снимается в той же транзакции при уходе из организации, удалении из проекта и понижении до Viewer (класс consistent, правила 19 и 20 PRD, D4, D7). | координатор |
| 4 | Какой редактор и формат у описания? | Tiptap со StarterKit, Link и TaskList, хранение в JSON ProseMirror, сервер проверяет белый список узлов и отметок, разрешает ссылки только `http`, `https` и `mailto` и ограничивает размер; HTML не хранится и не вставляется (класс consistent, D6, D8). | координатор |
| 5 | Как сохраняются правки в карточке? | Каждое поле сохраняется отдельно `PATCH` только этого поля: списки и отметки критериев сразу и оптимистично с откатом и toast «Не удалось сохранить»; название, описание и текст критерия во встроенном редакторе с «Сохранить» и «Отмена» (`Ctrl+Enter` сохраняет, `Esc` отменяет, не закрывая панель); для одного поля побеждает последняя запись (класс consistent, D4, D10). | координатор |
| 6 | Как API находит задачу по UUID и по ключу? | Один маршрут `.../projects/:projectKey/issues/:issueRef` принимает UUID или `KEY-N` для `GET` и `PATCH`; ключ с чужим префиксом, UUID задачи другого проекта и строка другого вида дают `404 ISSUE_NOT_FOUND` (D3, D6). | своё допущение |
| 7 | Какие переходы статуса разрешены в M2? | Любой из пяти статусов в любом порядке; доска и правила переходов появятся в M3, а `status_changed_at` и `completed_at` добавит M3 вместе с burndown (Non-Goals). | своё допущение |
| 8 | Что происходит при смене типа на эпик и обратно? | Правила проверяются для итогового состояния запроса: эпик без оценки (`EPIC_CANNOT_BE_ESTIMATED`) и без эпика (`EPIC_CANNOT_HAVE_EPIC`), эпик с дочерними задачами не меняет тип (`409 EPIC_HAS_CHILDREN`); интерфейс не снимает оценку сам, а показывает текст правила (D2, D10). | своё допущение |
| 9 | Какие пределы у полей? | Описание до 64 КБ JSON, критерии до 50 пунктов по 1–500 символов, метки задачи до 10, название метки 1–30 символов, палитра из 8 цветов по кругу (D3, D12). | своё допущение |
| 10 | Как хранятся критерии приёмки? | Массив `[{text, done}]` без идентификаторов пунктов, как в разделе 8 PRD; запрос заменяет список целиком (D3). | своё допущение |
| 11 | Как `issues` узнаёт о потере права исполнителем, не читая чужие таблицы? | Событие ухода `MemberDeparture` получает `userIds`, а `projects` вводит реестр `ProjectMemberExitHandlers`; оба обработчика вызывают `ReleaseAssigneesUseCase` в транзакции действия (D7). | своё допущение |
| 12 | Как избежать гонки проверки исполнителя и эпика? | Порядок блокировок «проект `FOR SHARE` → задача `FOR UPDATE` → эпик `FOR SHARE`» в `UpdateIssueUseCase`, совместимый с порядком снятия участника (D4). | своё допущение |
| 13 | Модальная ли панель? | Нет: `Sheet` с `modal={false}` без оверлея, клик по другой строке переключает карточку, клик вне панели её не закрывает (D9). | своё допущение |
| 14 | Где свойства в панели 560 px? | Списком над описанием, а не колонкой справа, потому что две колонки в 560 px сжимают описание (D11). | своё допущение |
| 15 | Что показывает спринт и автор без аккаунта? | Спринт всегда «Не в спринте» до M3 (`sprint: null` в контракте); автор, удаливший аккаунт, показан как «Удалённый пользователь» (D5, D6). | своё допущение |
| 16 | Откуда берутся списки кандидатов в исполнители и эпиков? | Из существующих запросов участников проекта и бэклога, без новых маршрутов чтения (D10). | своё допущение |
| 17 | Что не вошло в изменение размера M? | Управление метками, вкладки комментариев и истории, подзадачи, блокировка и удаление, исполнитель и метки в строке бэклога, realtime и обнаружение конфликтов, `status_changed_at` и `completed_at` (Non-Goals). | своё допущение |
