# Design

## Context

Мотивация описана в proposal.md, требования описаны в `specs/`. Здесь собрано только то, что определяет подход.

- Контекст `issues` (`apps/backend/src/modules/issues/`) содержит агрегат `Issue`, value object `IssueRef` (UUID или `KEY-N`), порты `IssueRepository`, `IssueDetailQuery` и `IssueUserDirectory` (имена и аватары через `createUserDirectory(prisma)`, удалённые пользователи не возвращаются) и `IssuesController` с маршрутами `GET` и `PATCH .../issues/:issueRef` под `@ProjectRoute()` и `@RequireProjectPermission`. Таблицы комментариев нет.
- Право `comment` уже есть в матрице `project-access` у Lead, Member и Viewer, но ни один маршрут его не требует.
- Контекст `projects` экспортирует `ResolveProjectAccessUseCase`, `CheckProjectAssigneeUseCase` и `ProjectMemberExitHandlers`. Участник проекта хранит `membershipId`, а `userId` даёт порт `OrganizationMemberDirectory.findActiveMembershipId`. Контекст `organizations` экспортирует `FindActiveMembershipUseCase`.
- Контракт `packages/contracts/src/issues/rich-text.ts` задаёт `richTextDocSchema` с белым списком узлов и отметок, ссылками `http`, `https` и `mailto`, пределом вложенности 32 и пределом размера `RICH_TEXT_MAX_BYTES = 65_536` (решение 26 плана M2).
- Фронтенд: `shared/ui/rich-text` содержит `RichTextEditor`, `RichTextView` и `richTextExtensions` на Tiptap 3, а виджет `issue-panel` рендерит `IssueCardBody` со свойствами, описанием и критериями. В `shared/ui` есть `tabs.tsx`, `dropdown-menu.tsx`, `alert-dialog.tsx` и `avatar.tsx`, сущность `project` экспортирует `projectMembersQuery` (участники проекта с `userId`, именем, аватаром и ролью), а `session` экспортирует `useCurrentUser`.
- E2E: фикстуры `createProject`, `addProjectMember` и `createIssue` уже есть, `tests/issue-panel.spec.ts` открывает карточку, а `tests/tenant-isolation.spec.ts` проверяет маршруты задач другой организации.

## Goals / Non-Goals

**Goals:**

- Документ комментария проходит тот же белый список, что и описание, и добавляет к нему только узел упоминания. XSS через комментарий невозможен по построению, как и через описание (NFR-SEC-06).
- Упоминания хранятся в `mentions` комментария и содержат только участников проекта, чтобы уведомления M3 (NTF-01) могли читать их без повторной проверки текста.
- Права на правку и удаление проверяет домен: только автор и только неудалённый комментарий.
- Редактор с упоминаниями остаётся в `shared/ui` и не знает о проектах: кандидатов ему передаёт вызывающий код.

**Non-Goals:**

- Уведомления об упоминаниях и о комментариях к моей задаче (NTF-01, M3), ответы, ветки, реакции и вложения (ISS-09).
- Правка и удаление чужих комментариев любой ролью, включая Lead и Owner.
- Упоминания в описании задачи: `richTextDocSchema` описания по-прежнему отклоняет узел упоминания.
- Запись комментариев в историю задачи: вкладку «История» и её события добавит `add-issue-history`.
- Постраничная загрузка комментариев и их обновление у других клиентов в реальном времени.

## Decisions

### D1. Слои и границы контекстов

Комментарии живут в контексте `issues`, потому что существуют только ради задачи и адресуются через её маршрут.

```
modules/issues/
├── domain/
│   ├── comment.ts                       # агрегат Comment: create, edit, delete
│   ├── comment-body.ts                  # value object: документ, пустота, размер, mentionedUserIds()
│   └── issues.errors.ts                 # + CommentNotFoundError, CommentNotAuthorError,
│                                        #   CommentBodyEmptyError, CommentBodyTooLargeError
├── application/
│   ├── ports/comment.repository.ts      # save, findForUpdate(issueId, commentId)
│   ├── ports/comment.query.ts           # listByIssue(issueId): без удалённых, по created_at, id
│   ├── ports/issue-participants.ts      # projectMembersAmong, activeMembersAmong (D4)
│   ├── ports/issue.repository.ts        # + findIdByRef(projectId, ref)
│   └── use-cases/add-comment, list-comments, edit-comment, delete-comment
├── infrastructure/                      # PrismaCommentRepository, PrismaCommentQuery, ContextIssueParticipants
└── presentation/issue-comments.controller.ts
```

- `projects` получает и экспортирует `FilterProjectMembersUseCase.execute({ organizationId, projectId, userIds })`, который возвращает тех из `userIds`, кто является явным участником проекта любой роли с активным членством. Адаптер `ContextIssueParticipants` вызывает его для упоминаний, а `FindActiveMembershipUseCase` контекста `organizations` вызывает для каждого различного автора списка. Так `issues` не читает таблицы `project_members` и `memberships`, а направление зависимостей `issues → projects → organizations` сохраняется.

Фронтенд (FSD):

| Слой | Слайс | Что добавляется |
| --- | --- | --- |
| `shared/ui` | `rich-text` | узел упоминания в `RichTextView`, проп `mentions` у `RichTextEditor` со списком подсказок (D7) |
| `shared/lib` | `format-date` | `formatDateTime(value, language)` с датой и временем |
| `entities` | `comment` | `issueCommentsQuery`, `commentKeys`, `CommentView` (автор, время, «изменён», текст) |
| `features` | `add-comment` | `AddCommentForm`, `useAddCommentMutation` |
| `features` | `manage-comment` | `CommentActions` («Изменить», «Удалить» с подтверждением), `EditCommentForm`, мутации правки и удаления |
| `widgets` | `issue-panel` | вкладки под критериями, вкладка «Комментарии» со списком, действиями своих комментариев и формой |

Вкладка комментариев лежит внутри виджета `issue-panel`, потому что слайсы одного слоя не импортируют друг друга, а отдельный виджет пришлось бы встраивать в панель через страницу.

### D2. Контракты

```ts
// rich-text.ts: белый список выносится в построитель, поведение richTextDocSchema не меняется
mentionNodeSchema = z.strictObject({ type: z.literal('mention'), attrs: z.strictObject({
  id: z.uuid(), label: z.string().min(1).max(100),
  mentionSuggestionChar: z.literal('@').nullable().optional() }) })
richTextDocSchema   // строчные узлы: text, hardBreak
commentDocSchema    // строчные узлы: text, hardBreak, mention; refine: есть непробельный текст или упоминание

// comments.ts
commentAuthorSchema = issueUserSchema.extend({ formerMember: z.boolean() })
commentSchema = z.object({ id: z.uuid(), body: commentDocSchema, author: commentAuthorSchema.nullable(),
  mentionedUserIds: z.array(z.string()), createdAt: z.string(), editedAt: z.string().nullable() })
commentsResponseSchema = z.array(commentSchema)
createCommentRequestSchema = z.strictObject({ body: commentDocSchema })
updateCommentRequestSchema = z.strictObject({ body: commentDocSchema })

ISSUE_ERROR_CODES += COMMENT_NOT_FOUND, COMMENT_NOT_AUTHOR
```

- Переименований и удалений схем нет. `richTextDocSchema`, `issueDetailSchema` и ответ бэклога не меняются, поэтому места в бэкенде и фронтенде не ломаются.
- Атрибуты узла `mention` повторяют то, что пишет `@tiptap/extension-mention` версии 3. Если исполнитель увидит у узла другой набор атрибутов, он сверяет его с тестом `shared/ui/rich-text` (D7), а не расширяет схему вслепую.
- `mentionedUserIds` открыт в ответе, чтобы сохранение упоминаний было наблюдаемым и проверялось через API и e2e.

### D3. Агрегат `Comment` и value object `CommentBody`

```ts
class CommentBody {
  static of(doc: unknown): CommentBody        // @throws CommentBodyEmptyError, CommentBodyTooLargeError
  mentionedUserIds(): string[]                // id узлов mention в порядке появления, без повторов
}
class Comment {
  static create(props: { id; organizationId; issueId; authorId; body; mentions: string[]; now: Date }): Comment
  /** @throws CommentNotFoundError when deleted, CommentNotAuthorError when actorId is not the author */
  edit(actorId: string, body: CommentBody, mentions: string[], now: Date): void
  /** @throws CommentNotFoundError when deleted, CommentNotAuthorError when actorId is not the author */
  delete(actorId: string, now: Date): void
}
```

- `CommentBody.of` проверяет размер `JSON.stringify(doc)` в UTF-8 не больше 65 536 байт и наличие непробельного текста или упоминания. Белый список узлов проверяет контракт на границе HTTP, потому что домен не импортирует `@takt/contracts`. Константу размера домен дублирует, как `IssueDescription`.
- `edit` записывает `editedAt = now` и не меняет `createdAt`. `delete` записывает `deletedAt`, после чего `edit` и повторный `delete` дают `CommentNotFoundError`, то есть `404 COMMENT_NOT_FOUND`.
- Проверка автора стоит раньше любых других изменений, поэтому чужой запрос не меняет комментарий.

### D4. Упоминания и автор

- `AddCommentUseCase` и `EditCommentUseCase` берут `body.mentionedUserIds()` и передают их в `IssueParticipants.projectMembersAmong(organizationId, projectId, ids)`. Результат в порядке появления в тексте становится `mentions` комментария. Узлы упоминаний не участников остаются в документе с сохранённой подписью, и ошибки нет (решение 2 ниже).
- Подпись упоминания хранится в документе и показывается как есть. Переименование пользователя старые упоминания не меняет, а интерфейс не ищет пользователя по `id` при показе.
- `ListCommentsUseCase` читает комментарии, берёт имена и аватары авторов из `IssueUserDirectory` и признак членства из `IssueParticipants.activeMembersAmong(organizationId, authorIds)`. Автор, которого нет в справочнике, отдаётся как `author: null` («Удалённый пользователь»). Автор из справочника без активного членства получает `formerMember: true` («бывший участник», MEM-07).

### D5. HTTP API

| Маршрут | Право | Тело | Ответ | Ошибки |
| --- | --- | --- | --- | --- |
| `GET /api/organizations/:orgId/projects/:projectKey/issues/:issueRef/comments` | `view` | — | `200`, `commentsResponseSchema` | `404 ORGANIZATION_NOT_FOUND`, `404 PROJECT_NOT_FOUND`, `404 ISSUE_NOT_FOUND` |
| `POST .../issues/:issueRef/comments` | `comment` | `createCommentRequestSchema` | `201`, `commentSchema` | `400`, `403 FORBIDDEN_PROJECT_ROLE`, `404 …` |
| `PATCH .../issues/:issueRef/comments/:commentId` | `comment` | `updateCommentRequestSchema` | `200`, `commentSchema` | `400`, `403 COMMENT_NOT_AUTHOR`, `404 …`, `404 COMMENT_NOT_FOUND` |
| `DELETE .../issues/:issueRef/comments/:commentId` | `comment` | — | `204` | `403 COMMENT_NOT_AUTHOR`, `404 …`, `404 COMMENT_NOT_FOUND` |

- Guard проверяет организацию, проект и право раньше поиска задачи. В M2 право `comment` есть у всех ролей проекта, поэтому `403 FORBIDDEN_PROJECT_ROLE` на этих маршрутах не возникает, но декоратор ставится, чтобы будущая роль без права получила отказ.
- Задача ищется через `IssueRef.parse` и `IssueRepository.findIdByRef(projectId, ref)`. Комментарий ищется по паре `(issueId, commentId)`, поэтому комментарий другой задачи или чужой организации даёт `404 COMMENT_NOT_FOUND`. `commentId` не в формате UUID тоже даёт `404 COMMENT_NOT_FOUND`.
- Правка и удаление выполняются в `UnitOfWork.run` с блокировкой строки комментария (`findForUpdate`), поэтому одновременные правка и удаление не воскрешают удалённый комментарий. Ответы `POST` и `PATCH` строятся тем же преобразованием, что и элемент `GET`.

### D6. Хранение

- Таблица `comments`: `id uuid`, `organization_id uuid`, `issue_id uuid`, `author_id uuid → users(id) ON DELETE NO ACTION`, `body jsonb NOT NULL`, `mentions uuid[] NOT NULL DEFAULT '{}'`, `created_at`, `edited_at NULL`, `deleted_at NULL`. Составной внешний ключ `(organization_id, issue_id) → issues(organization_id, id)` с `ON DELETE CASCADE` не даёт связать комментарий с задачей другой организации (правило 10 PRD). Индекс `(issue_id, created_at)`.
- Имя столбца `mentions` взято из раздела 8 PRD. Пользователи удаляются мягко, поэтому `author_id` всегда ссылается на существующую строку `users`.
- Список читается одним запросом `WHERE issue_id = $1 AND deleted_at IS NULL ORDER BY created_at, id`. Постраничной загрузки нет: в M2 у задачи ожидаются десятки комментариев, а предел размера документа ограничивает ответ.

### D7. Упоминания в редакторе Tiptap

- Зависимости фронтенда: `@tiptap/extension-mention` и `@tiptap/suggestion` версии 3 и `@floating-ui/dom` для позиции списка подсказок.
- `RichTextView` всегда включает узел `mention` и рисует его чипом `@Имя` с классом акцента. Описание задачи узлов упоминания не содержит, поэтому описание показывается как раньше.
- `RichTextEditor` получает необязательный проп `mentions?: { candidates: MentionCandidate[] }` с `MentionCandidate = { id, label, avatarUrl }`. Без пропа редактор описания работает как раньше и не создаёт узлов упоминания. С пропом редактор добавляет `Mention` с `suggestion.char = '@'`: `items` фильтрует кандидатов по вхождению введённой строки в имя без учёта регистра, а `render` монтирует `MentionList` через `ReactRenderer` и ставит его под курсор через `computePosition`.
- `MentionList` имеет роль `listbox` с пунктами `option`, показывает аватар (`shared/ui/avatar`) и имя, двигает выбор `↑` и `↓`, вставляет `Enter` и кликом и показывает «Никого не найдено» без совпадений. `Esc` закрывает только список и останавливает всплытие, поэтому панель не закрывается (требование «Закрытие карточки» `issue-panel`).
- Тест `shared/ui/rich-text` проверяет, что документ с упоминанием из редактора проходит `commentDocSchema`, а документ без пропа `mentions` по-прежнему проходит `richTextDocSchema`.

### D8. Вкладка «Комментарии» на фронтенде

- Под разделом критериев `IssuePanel` рендерит `Tabs` с одной вкладкой «Комментарии N», где N равно длине загруженного списка, а пока список грузится, число не показывается. `add-issue-history` добавит вторую вкладку «История».
- Комментарий показывает аватар, имя, пометку «бывший участник» или «Удалённый пользователь», время создания через `formatDateTime`, пометку «изменён», если `editedAt` не пуст, и текст через `RichTextView`.
- `AddCommentForm` показывается при праве `comment`. Кнопка «Отправить» недоступна, пока редактор пуст или запрос выполняется. `Ctrl+Enter` или `Cmd+Enter` отправляет, а при открытом списке упоминаний `Enter` выбирает кандидата. Отправка не оптимистична: после ответа `201` комментарий добавляется в конец кэша списка и редактор очищается, а при ошибке показывается «Не удалось отправить комментарий», и текст остаётся.
- Кандидаты в упоминания берутся из `projectMembersQuery` без фильтра по роли, поэтому Owner и Admin вне проекта в списке не показаны, а новый маршрут чтения не нужен.
- `CommentActions` показывается только у комментария, где `author?.userId` равен `id` текущего пользователя. «Изменить» открывает `EditCommentForm` на `RichTextEditor` с теми же кандидатами и кнопками «Сохранить» и «Отмена», `Esc` отменяет без запроса. «Удалить» открывает `AlertDialog` «Удалить комментарий?» и после ответа `204` убирает комментарий из кэша. Ошибка правки показывает «Не удалось сохранить» и оставляет редактор открытым, ошибка удаления показывает «Не удалось удалить комментарий». Ответ `404 COMMENT_NOT_FOUND` инвалидирует список.
- Тексты добавляются в пространство имён `issue` словарей RU и EN под ключом `comments`.

### D9. Документы

`apps/backend/CLAUDE.md` дополняется экспортом `FilterProjectMembersUseCase` и портом `IssueParticipants`. `apps/frontend/CLAUDE.md` дополняется правилом, что упоминания в редактор передаются пропом `mentions`, а `shared/ui/rich-text` не читает данные проектов.

## Risks / Trade-offs

- [Список упоминаний Tiptap опирается на позицию курсора, которой нет в jsdom] → `src/test/setup.ts` уже подменяет `getClientRects` и `getBoundingClientRect`. Компонентный тест проверяет фильтр, клавиши и вставку узла, а ввод `@` и выбор в настоящем браузере проверяет e2e.
- [Упоминание не участника тихо выпадает из `mentions`] → Принято координатором как предварительное решение (needs-review). Автор видит «@Имя» в тексте, но уведомления M3 этот человек не получит. Если позже решат возвращать ошибку, достаточно поменять use case и добавить код ошибки, контракт ответа не меняется.
- [Признак бывшего участника требует запроса членства на каждого автора] → Различных авторов у задачи мало, и запросы идут через экспортированный use case `organizations`. Если списки вырастут, адаптер можно заменить пакетным запросом без изменения порта.
- [Нет постраничной загрузки] → В M2 это допустимо (D6). Контракт отдаёт массив, и пагинация в будущем потребует новой формы ответа, которую можно ввести отдельным маршрутом.
- [Удалённый комментарий пропадает без следа] → Комментарии в M2 плоские, без ответов, поэтому заглушка не сохраняет контекст (решение 3 ниже). Строка остаётся в базе с `deleted_at`.

## Migration Plan

1. Миграция Prisma создаёт таблицу `comments` с индексом и внешними ключами. Существующие данные не меняются.
2. Откат выполняется обратной миграцией: таблица удаляется, а карточка задачи работает без вкладки комментариев после отката кода.
3. Dev-база получает миграцию через `pnpm --filter @takt/backend db:deploy`.

## Test seams

Уровни: «контракты» (тест схемы в `@takt/contracts`), «domain unit» (агрегат или value object без моков), «use case unit» (use case на fake-адаптерах из `testing/`), «backend integration» (supertest через `createTestApp()` или адаптер на PostgreSQL в Testcontainers), «frontend component» (Testing Library и MSW через `renderWithProviders`), «e2e» (Playwright).

| Требование | Сценарии | Workspace | Публичный интерфейс | Уровень |
| --- | --- | --- | --- | --- |
| Текст комментария | Комментарий с форматированием и ссылкой, Пустой комментарий, Ссылка со схемой javascript, Слишком большой комментарий | contracts | `commentDocSchema.safeParse`, `richTextDocSchema.safeParse` (узел упоминания отклоняется) | контракты |
| Добавление комментария, Правка своего комментария | Member комментирует задачу, Автор правит комментарий (форма запросов и ответа) | contracts | `createCommentRequestSchema`, `updateCommentRequestSchema`, `commentSchema` | контракты |
| Текст комментария; Упоминания в комментарии | Пустой комментарий, Слишком большой комментарий, Упоминание участников проекта (повторы) | backend | `CommentBody.of`, `CommentBody.mentionedUserIds` | domain unit |
| Правка своего комментария, Удаление своего комментария | Автор правит комментарий, Owner правит чужой комментарий, Правка удалённого комментария, Автор удаляет комментарий, Lead удаляет чужой комментарий, Повторное удаление | backend | `Comment.edit`, `Comment.delete` | domain unit |
| Упоминания в комментарии | Упоминание участников проекта, Упоминание не участника проекта | backend | `FilterProjectMembersUseCase` на in-memory адаптерах | use case unit |
| Упоминания в комментарии | все сценарии | backend | `AddCommentUseCase`, `EditCommentUseCase` с fake `IssueParticipants` | use case unit |
| Автор комментария | все сценарии | backend | `ListCommentsUseCase` с fake `IssueUserDirectory` и `IssueParticipants` | use case unit |
| Список комментариев | все сценарии | backend | `PrismaCommentQuery.listByIssue`, `PrismaCommentRepository` на PostgreSQL | backend integration |
| Добавление комментария, Текст комментария, Упоминания в комментарии | все сценарии | backend | `POST .../issues/:issueRef/comments`, затем `GET .../comments` | backend integration |
| Список комментариев, Автор комментария | все сценарии | backend | `GET .../issues/:issueRef/comments` после удаления участника из организации и удаления аккаунта | backend integration |
| Правка своего комментария, Упоминания в комментарии | все сценарии, Правка пересчитывает упоминания | backend | `PATCH .../comments/:commentId` | backend integration |
| Удаление своего комментария | все сценарии | backend | `DELETE .../comments/:commentId`, затем `GET .../comments` | backend integration |
| Изоляция комментариев | все сценарии | backend | все четыре маршрута в `tenant-isolation.int-spec.ts` | backend integration |
| Упоминание через @ в редакторе | Упоминание участника, Esc в списке упоминаний, Нет совпадений | frontend | `RichTextEditor` с пропом `mentions` и `RichTextView` из `shared/ui/rich-text` | frontend component |
| Вкладка «Комментарии» в карточке, Автор комментария в интерфейсе | все сценарии | frontend | `IssuePanel` с MSW комментариев | frontend component |
| Отправка комментария | все сценарии | frontend | `IssuePanel` с правами Lead и Viewer и ответами MSW `201` и `500` | frontend component |
| Упоминание через @ в редакторе | Кандидаты в упоминания, Упоминание участника | frontend | `IssuePanel` с MSW участников проекта | frontend component |
| Правка и удаление комментария в интерфейсе | все сценарии | frontend | `IssuePanel` с комментариями текущего пользователя и другого автора | frontend component |
| Отправка комментария, Упоминание через @ в редакторе, Упоминания в комментарии, Правка и удаление комментария в интерфейсе | Отправка с форматированием, Упоминание участника, Упоминание участников проекта, Правка своего комментария, Удаление своего комментария | e2e | Lead пишет комментарий с жирным словом и упоминанием Веры через `@`, видит `mentionedUserIds` в ответе, перезагружает, правит и удаляет комментарий | e2e |
| Добавление комментария, Отправка комментария, Правка своего комментария, Правка и удаление комментария в интерфейсе | Неявный Viewer комментирует задачу, Viewer отправляет комментарий, Чужой комментарий | e2e | неявный Viewer отправляет комментарий `Ctrl+Enter`, не видит действий у комментария Lead, а `PATCH` и `DELETE` его сессией отвечают `403 COMMENT_NOT_AUTHOR` | e2e |
| Автор комментария в интерфейсе | Бывший участник | e2e | Вера комментирует, Lead удаляет Веру из организации через API и видит «бывший участник» | e2e |
| Изоляция комментариев | все сценарии | e2e | `tenant-isolation.spec.ts`: маршруты комментариев задачи «Beta» через API | e2e |

Сценарии без e2e (пустой и слишком большой комментарий, ссылка `javascript:`, упоминание не участника, пересчёт упоминаний при правке, порядок списка, удалённый аккаунт автора, правка удалённого комментария, комментарий другой задачи в адресе, повторное удаление, ошибка отправки, отмена правки, `Esc` и пустой список упоминаний, кандидаты в упоминания) проверяются domain, integration и компонентными тестами. Ошибку сервера e2e не может вызвать без подмены бэкенда, а остальные сценарии являются вариантами одного маршрута или одного элемента интерфейса и не являются отдельными пользовательскими путями.

## Decisions from the night run

| # | Вопрос | Ответ | Кто решил |
| --- | --- | --- | --- |
| 1 | Кого можно упомянуть через `@`? | Только явных участников проекта любой роли (Lead, Member, Viewer) с активным членством в организации; подсказки берутся из существующего списка участников проекта (класс from-source, PRD §12 правило 11, D4, D8). | координатор |
| 2 | Что сервер делает с упоминанием не участника проекта? | Записывает в `mentions` только тех, кто сейчас участник проекта; остальные узлы упоминаний остаются в тексте с подписью, ошибки нет. Ответ предварительный (needs-review): правило 11 ограничивает упоминания участниками проекта, но не говорит, ошибка это или пропуск (D4). | координатор |
| 3 | Что видно на месте удалённого комментария? | Комментарий пропадает у всех, API его не возвращает, заглушки нет; в базе мягкое удаление через `deleted_at`. Причина: комментарии M2 плоские, без ответов, и заглушка не сохраняет контекст (класс consistent, D3, D6). | координатор |
| 4 | Как показывать автора, ушедшего из организации? | Имя и аватар с пометкой «бывший участник», если членство автора в организации неактивно; удалённый аккаунт показан как «Удалённый пользователь» (класс from-source, PRD MEM-07, D4). | координатор |
| 5 | Может ли Lead, Admin или Owner править и удалять чужие комментарии? | Нет: править и удалять может только автор, остальные получают `403 COMMENT_NOT_AUTHOR`; так сформулирован план M2 («автор может отредактировать и удалить свой комментарий») (D3). | своё допущение |
| 6 | Как упоминание хранится в документе? | Строчный узел `mention` с `id` пользователя и подписью в белом списке только для комментариев; описание задачи упоминаний не принимает; подпись показывается как сохранена (D2, D4). | своё допущение |
| 7 | Виден ли список упомянутых в API? | Да, полем `mentionedUserIds` ответа комментария, чтобы сохранение упоминаний было наблюдаемым (D2). | своё допущение |
| 8 | Какие пределы у комментария? | Тот же предел 64 КБ JSON и вложенности 32, что у описания; пустой документ или документ из одних пробелов без упоминаний отклоняется (D2, D3). | своё допущение |
| 9 | В каком порядке и сколько комментариев выдаётся? | Все неудалённые комментарии от старых к новым, без постраничной загрузки; новый комментарий встаёт в конец (D6). | своё допущение |
| 10 | Где комментарии в карточке? | Вкладка «Комментарии N» под критериями приёмки; вкладку «История» добавит `add-issue-history` (D8). | своё допущение |
| 11 | Оптимистичны ли отправка, правка и удаление? | Нет: список меняется после ответа сервера; при ошибке отправки текст остаётся в редакторе, удаление требует подтверждения «Удалить комментарий?» (D8). | своё допущение |
| 12 | Как `issues` узнаёт об участниках проекта и о членстве автора, не читая чужие таблицы? | Через порт `IssueParticipants` с адаптером над новым `FilterProjectMembersUseCase` контекста `projects` и `FindActiveMembershipUseCase` контекста `organizations` (D1, D4). | своё допущение |
| 13 | Что не вошло в изменение? | Уведомления (NTF-01), ответы и реакции, вложения, модерация чужих комментариев, упоминания в описании, запись в историю, постраничная загрузка и realtime (Non-Goals). | своё допущение |
