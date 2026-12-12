# Night report

The coordinator starts one **Reporter** worker at the end of the run (model `sonnet`, effort `medium`) with the spec below plus the unattended contract. The coordinator fills in the placeholders from the run log and the plan files.

The report is written in Russian, because it is documentation for the human. It describes behaviour and decisions, not a list of commits.

## Reporter spec

```text
Target: the night run of <date>. Worktree <worktree>, branch feature/<slug>, base <base>.
Changes of this run: <list: change, status, archive path or blocking reason>.
Run log: <coordinator checkout>/.nightly/runs/<date>.md. Milestone plan: docs/nightly/<milestone-id>.md.
Output folder: <worktree>/.nightly/reports/<date>/ (create it). Stay inside the worktree: writes elsewhere may need a permission nobody can give.
Change: write the report as Markdown, capture screenshots and convert the report to DOCX.

1. Screenshots.
   a. Find the frontend pages the run added or changed: the screens named in the proposals and design.md of the archived changes, and the route files in `git diff --name-only <base>..HEAD -- apps/frontend/src`. List public pages with auth "guest" and pages behind sign-in with auth "user".
   b. A page that needs data (a project, a sprint) needs a setup in e2e/screenshots/setups.ts that creates the data through the API with page.request and returns the final path. Add the setups you need, run `pnpm --filter @takt/e2e typecheck` and commit them: `test(e2e): add screenshot setups for <milestone-id>`.
   c. Write the routes to <output>/routes.json as [{"name": "profile", "path": "/me/profile", "auth": "user", "setup": "optional-key"}].
   d. Run in the worktree:
      SHOTS_ROUTES=<output>/routes.json SHOTS_DIR=<output>/shots pnpm --filter @takt/e2e screenshots
      It writes <name>-desktop.png and <name>-mobile.png for every route. If a route fails, fix its setup once; if it still fails, leave it out and name it in the report.
   e. Open every screenshot with the Read tool and check that it shows the page, not an error, a spinner or a sign-in form. Retake or drop broken ones.
2. Code tree: `git diff --name-only <base>..HEAD -- apps packages e2e | tree --fromfile --noreport .` Keep it under about 60 lines: if it is longer, cut it at the slice or module level and say that it is shortened.
3. Write <output>/report.md with the structure below.
4. Convert: python3 .claude/skills/nightly-ai-fabric/scripts/md_to_docx.py <output>/report.md <output>/nightly-report-<date>.docx
5. Check the result: python3 -c "import docx,sys; d=docx.Document(sys.argv[1]); print(len(d.paragraphs), len(d.inline_shapes))" <docx>. The number of pictures must equal the number of screenshots in the Markdown.
Constraints: only e2e/screenshots/setups.ts may change in the repository. Do not edit application code.
Acceptance: the DOCX exists, the picture count matches, and the summary gives its path.
```

## Report structure

Write plain Markdown in the subset `md_to_docx.py` supports: `#`, `##`, `###`, paragraphs, `-` and `1.` lists, fenced code blocks, pipe tables, images on their own line, `**bold**`, `` `code` `` and links. No HTML, no nested lists, no footnotes.

~~~markdown
# Ночной отчёт Takt за <дата>

## Итоги

| Показатель | Значение |
| --- | --- |
| Milestone | M2. Проекты и бэклог |
| Ветка и PR | `feature/projects-and-backlog`, <ссылка на PR или «PR не открыт: …»> |
| Изменения | 3 архивировано, 1 заблокировано |
| Вопросы воркеров | 9, из них 2 требуют ревью |
| Проверки | `pnpm check` ✓, `pnpm test:e2e` ✓ (47 тестов) |
| Длительность | 23:05–04:40 |
| Указание оператора | «заверши milestone» → `milestones:1`, `until:07:00` |

Два или три предложения о том, что теперь умеет продукт.

## Что добавлено

### <Название изменения по-русски> (`<change-name>`)

Что пользователь теперь может сделать, своими словами, по требованиям из specs/. Затем список сценариев: одна строка на сценарий, без Given/When/Then. Ссылка на требования PRD (ORG-01, ORG-02).

## Архитектурные решения

Для каждого изменения: решения из design.md (что выбрано, почему, какая альтернатива отвергнута), затронутые bounded contexts и FSD-слои, новые сущности и миграции. Новые ADR, если появились.

```text
<дерево изменённого кода>
```

## Важное по реализации

Отклонения от плана, о которых сообщили исполнители, сценарии со слабым покрытием, тесты, изменённые после падения, отложенные находки ревью.

## Требует ревью

Таблица решений класса needs-review из журнала решений: изменение, вопрос, принятое решение, почему источники его не определили. Затем заблокированные изменения: шаг, причина, что нужно от человека.

## Скриншоты

### <Страница>

| Desktop | Mobile |
| --- | --- |
| ![Desktop, 1440 px](shots/profile-desktop.png) | ![Mobile, Pixel 8](shots/profile-mobile.png) |

## Журнал ночи

Короткая хронология из run log: шаги, ретраи, сбои.
~~~

A table whose body rows contain only images becomes a picture strip with equal heights, so desktop and mobile sit side by side.
