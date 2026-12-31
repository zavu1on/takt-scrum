# Tasks

## 1. [contracts] Запрос и ответ примера

- [x] 1.1 [contracts] Добавить в `projects` схемы `createExampleProjectRequestSchema` и `exampleProjectResponseSchema` по design D4: строгий объект с языком `ru` или `en` и ответ с ключом проекта (covers example-project: Неизвестный язык). `verify: pnpm --filter @takt/contracts test && pnpm --filter @takt/contracts build && pnpm typecheck`

## 2. [backend] Создание проекта «Пример»

- [ ] 2.1 [backend] Создавать маршрутом `POST /api/organizations/:orgId/projects/example` проект с тремя эпиками и двенадцатью готовыми к спринту задачами на языке запроса, целиком в одной транзакции и с одним событием истории на задачу, по design D1, D2 и D5 (covers example-project: Owner создаёт пример, Сбой посреди создания, Бэклог примера, Задачи готовы к спринту, Карточка задачи примера, Английский пример, Неизвестный язык). `verify: pnpm --filter @takt/backend typecheck && pnpm --filter @takt/backend test:unit example && pnpm --filter @takt/backend test:int example-project`
- [ ] 2.2 [backend] Давать примеру свободный ключ, когда `PRM` или `EXM` занят, и отказывать без права создавать проекты и без членства в организации, по design D3 (covers example-project: Ключ занят архивным проектом, Пример создан ещё раз, Все варианты ключа заняты, Member при выключенном флаге, Member при включённом флаге, Чужая организация). `verify: pnpm --filter @takt/backend typecheck && pnpm --filter @takt/backend test:int example-project projects.controller`

## 3. [frontend] Пустые состояния главной и «Участников»

- [ ] 3.1 [frontend] Загружать пример кнопкой «Загрузить пример» в пустом состоянии главной в новой фиче `load-example-project` по design D6: язык интерфейса в запросе, недоступная кнопка до ответа, переход в бэклог, сообщения об ошибке и об отобранном праве, тексты на двух языках (covers organization-home: Пример с главной, Английский интерфейс, Повторное нажатие, Member не видит кнопку примера, Сервер ответил ошибкой, Право отобрали). `verify: pnpm --filter @takt/frontend typecheck && pnpm --filter @takt/frontend exec vitest run src/pages/org-home src/features/load-example-project src/shared/i18n`
- [ ] 3.2 [frontend] Показывать в «Участниках» организации с одним участником блок «Пригласите команду» с переходом в «Приглашения» и скрывать поиск и фильтр по design D7 (covers organization-members: Единственный участник, Переход к приглашениям, В организации двое, Последнего коллегу удалили при активном поиске, Поиск участника, Фильтр по роли, Ничего не найдено, Смена роли из таблицы, Удаление с подтверждением, Member видит таблицу без действий, Admin не управляет Owner). `verify: pnpm --filter @takt/frontend typecheck && pnpm --filter @takt/frontend exec vitest run src/pages/org-settings-members src/widgets/members-table src/shared/i18n`

## 4. [e2e] От пустой организации до первого спринта

- [ ] 4.1 [e2e] Проверить в `organization-home.spec.ts` путь Owner: пустая главная, «Загрузить пример», бэклог примера и проект в сайдбаре, создание спринта, перенос двух задач и старт; в существующем тесте новой организации проверить, что Member без права не видит кнопку примера (covers organization-home: Пример с главной, Первый спринт из примера, Member не видит кнопку примера). `verify: pnpm --filter @takt/e2e typecheck && pnpm --filter @takt/e2e exec playwright test tests/organization-home.spec.ts`
- [ ] 4.2 [e2e] Проверить в `organizations.spec.ts` блок «Пригласите команду» у единственного участника и переход в «Приглашения», а в `responsive.spec.ts` пустую главную с двумя кнопками и «Участников» с одним человеком на 390, 768 и 1280 px (covers organization-members: Единственный участник, Переход к приглашениям). `verify: pnpm --filter @takt/e2e typecheck && pnpm --filter @takt/e2e exec playwright test tests/organizations.spec.ts tests/responsive.spec.ts`
