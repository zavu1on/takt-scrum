# Design

## Context

Мотивация описана в proposal.md. Здесь собрано только то, что определяет подход.

- `GET /api/me` (`src/auth/me.controller.ts`) отдаёт профиль из сессии Better Auth. Поля `avatarUrl`, `timezone`, `locale`, `theme` и `deletedAt` уже есть в таблице `users`, поэтому миграция не нужна. Better Auth не даёт менять `locale` и `theme` (`input: false`), а `apps/backend/CLAUDE.md` прямо откладывает профиль и удаление аккаунта до собственного контекста со слоями.
- ADR 00 (правило 6) уже решил, что удаление аккаунта является собственным эндпоинтом с soft delete, отзывом сессий и хуком `databaseHooks.session.create.before`. Открытыми в ADR 00 остались библиотека i18n и перенос дизайн-токенов PRD 15 в тему shadcn.
- Фронтенд работает на нейтральной теме shadcn со шрифтом Geist. Тема хранится только в `localStorage` и применяется после монтирования React, поэтому при перезагрузке страница мигает. Все строки захардкожены по-русски. Блок «Безопасность» и баннер подтверждения живут на заглушке `/onboarding`, и туда же ведут callback-адреса подтверждения email, смены email и привязки GitHub.
- Решения, принятые с человеком до написания артефактов: хранилище на RustFS из образа `rustfs/rustfs` (официальный MinIO CE больше не публикует образы, образы MinIO на Docker Hub и quay.io требуют авторизации, а реестр Chainguard `cgr.dev` недоступен из сети разработчика), чистый soft delete с занятым email, i18n на react-i18next в этом изменении с переводом фронтенда и писем, анимации только средствами CSS, затемнённые текстовые оттенки токенов, настройки на подмаршрутах `/me/*`, смешанная модель сохранения, подтверждение удаления паролем или email со свежей сессией, экран приветствия на `/onboarding`.

## Goals / Non-Goals

**Goals:**

- Профиль и удаление аккаунта живут в bounded context `profile` со слоями DDD, а Better Auth остаётся обвязкой идентификации.
- Дизайн-токены, шрифты, движение и i18n становятся фундаментом, на котором следующие изменения M1 строят экраны без переделок.
- Каждое состояние интерфейса (загрузка, правка, отправка, успех, ошибка, пусто) имеет описанный вид и переход, а исполнитель не придумывает UX сам.

**Non-Goals:**

- Организации и правило «единственный Owner не удаляет аккаунт». Оно появится в изменении про организации как дополнительная проверка в `UserProfile.delete`.
- Восстановление удалённого аккаунта, физическое удаление и анонимизация данных.
- Список активных сессий, отвязка способов входа, 2FA.
- Сайдбар, переключатель организаций, командная палитра и хоткеи из PRD 14.2. Шапка этого изменения станет верхней частью будущего каркаса.
- Перевод логов и Swagger-описаний. Ответы API остаются на английском, интерфейс переводит их по коду.

## Decisions

### D1. Bounded context `profile`

Новый модуль `apps/backend/src/modules/profile/` делится на четыре слоя по правилам `apps/backend/CLAUDE.md`.

```
modules/profile/
├── domain/
│   ├── user-profile.ts            # агрегат UserProfile
│   ├── display-name.ts            # value object: trim, 1–64 символа
│   ├── time-zone.ts               # value object: имя IANA
│   ├── preferences.ts             # enum Locales, enum Themes
│   ├── avatar.ts                  # abstract Avatar, StoredAvatar, ExternalAvatar, enum AvatarKinds
│   ├── deletion-proof.ts          # abstract DeletionProof, PasswordProof, EmailProof
│   └── profile.errors.ts          # доменные ошибки с кодами из PROFILE_ERROR_CODES
├── application/
│   ├── ports/  user-profile.repository.ts, image-processor.ts,
│   │           password-verifier.ts, clock.ts
│   └── use-cases/ update-profile, upload-avatar, remove-avatar, get-avatar, delete-account
├── infrastructure/
│   ├── prisma-user-profile.repository.ts
│   ├── sharp-image-processor.ts
│   └── argon2-password-verifier.ts
├── presentation/
│   ├── profile.controller.ts      # PATCH /api/me, DELETE /api/me
│   ├── avatar.controller.ts       # PUT|DELETE /api/me/avatar, GET /api/avatars/:avatarId
│   └── profile-error.mapping.ts   # доменная ошибка → HTTP-статус и code
├── testing/  in-memory-user-profile.repository.ts, fake-image-processor.ts,
│             fake-password-verifier.ts, fixed-clock.ts
└── profile.module.ts              # импортирует StorageModule ради порта ObjectStorage
```

Файлы аватаров контекст сохраняет через порт `ObjectStorage` модуля платформы `src/storage/` (D3), так же как контексты отправляют письма через порт `MailQueue` модуля `src/mail/`. Собственного порта хранилища у контекста нет.

**Агрегат `UserProfile`** хранит `id`, `email`, `DisplayName`, `TimeZone`, `locale`, `theme`, `Avatar | null`, `hasPassword`, `deletedAt`. Методы: `rename`, `changeTimeZone`, `changeLocale`, `changeTheme`, `replaceAvatar(stored)` (возвращает прежний `StoredAvatar`, который надо удалить из хранилища), `removeAvatar()` (то же), `delete(proof, now)`. `UserProfile.restore(...)` восстанавливает агрегат из БД.

**Аватар.** `StoredAvatar(avatarId)` отдаёт адрес `/api/avatars/<avatarId>`, `ExternalAvatar(url)` хранит адрес GitHub. В колонке `avatar_url` хранится готовый адрес, а маппер распознаёт `StoredAvatar` по префиксу `/api/avatars/`. Отдельная колонка ключа объекта потребовала бы миграцию и синхронизацию двух полей ради одного префикса.

**Удаление.** Правила живут в `UserProfile.delete(proof, now)`:

| Пользователь | Нужное доказательство | Ошибка |
| --- | --- | --- |
| есть пароль | `PasswordProof(verified: true)` | `DELETION_PASSWORD_INVALID`, если пароль неверный или передан email |
| нет пароля | `EmailProof(email, sessionCreatedAt)`: email совпадает без учёта регистра | `DELETION_EMAIL_MISMATCH` |
| нет пароля | `now - sessionCreatedAt ≤ 24 ч` | `DELETION_REAUTH_REQUIRED` |

Пароль проверяет порт `PasswordVerifier` до вызова домена, потому что argon2 является инфраструктурой. Домен получает только результат проверки.

**Атомарность удаления.** `PrismaUserProfileRepository.save` для только что удалённого агрегата в одной транзакции ставит `deleted_at` и удаляет все строки `sessions` пользователя. «У удалённого пользователя нет сессий» является инвариантом хранения, поэтому он выполняется в адаптере. Порт `UnitOfWork` ради одного места отвергнут как лишняя абстракция.

**Чтение таблиц.** Репозиторий читает `users` и проверяет наличие строки `accounts` с `provider_id = 'credential'`. Модуль `auth` не является bounded context'ом (см. `apps/backend/CLAUDE.md`), поэтому правило «контекст не читает чужие таблицы» не нарушается.

**`GET /api/me`** остаётся в `src/auth/me.controller.ts`, чтобы не трогать работающий маршрут и его тесты.

### D2. HTTP API профиля

| Маршрут | Тело | Ответ | Ошибки |
| --- | --- | --- | --- |
| `PATCH /api/me` | `updateProfileRequestSchema` | `200`, `currentUserResponseSchema` | `400` валидация |
| `PUT /api/me/avatar` | `multipart/form-data`, поле `file` | `200`, `currentUserResponseSchema` | `413 AVATAR_TOO_LARGE`, `400 AVATAR_INVALID_IMAGE` |
| `DELETE /api/me/avatar` | — | `200`, `currentUserResponseSchema` | — |
| `GET /api/avatars/:avatarId` | — | `200 image/webp` | `404`, `401` |
| `DELETE /api/me` | `deleteAccountRequestSchema` | `204`, `Set-Cookie` очищает cookie сессии | `400 DELETION_PASSWORD_INVALID`, `400 DELETION_EMAIL_MISMATCH`, `403 DELETION_REAUTH_REQUIRED` |

- Ответ профиля строится из агрегата тем же маппингом, что и `GET /api/me`. Чтобы вкладки не расходились, фронтенд после мутации кладёт ответ в кеш `currentUser`.
- Загрузка идёт через `FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: AVATAR_MAX_BYTES, files: 1 } })`. Ошибку `LIMIT_FILE_SIZE` presentation переводит в `413 AVATAR_TOO_LARGE`.
- `GET /api/avatars/:avatarId` отдаёт поток из хранилища с заголовками `Content-Type: image/webp`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, max-age=31536000, immutable` и `Content-Security-Policy: default-src 'none'`. Маршрут закрыт сессией, как весь API.
- Cookie сессии очищается по имени из конфигурации Better Auth. Модуль `auth` экспортирует функцию с именем cookie, чтобы `profile` не дублировал строку.
- `AllExceptionsFilter` получает таблицу `profile-error.mapping.ts`, а доменные ошибки с кодом попадают в поле `code` ответа (D4).

### D3. Модуль платформы `src/storage/` и обработка изображений

**Модуль.** Хранение файлов понадобится не только профилю: позже появятся вложения задач и документы организаций. Поэтому вся работа с объектным хранилищем живёт в модуле платформы `src/storage/` рядом с `src/mail/` и устроена так же: слои внутри, а наружу экспортируется один порт.

```
src/storage/
├── domain/
│   ├── object-key.ts          # value object: относительный путь без `..` и ведущего `/`,
│   │                          # сегменты из [a-z0-9._-], не длиннее 512 символов
│   └── stored-object.ts       # StoredObject: key, contentType, size, body (поток)
├── application/ports/
│   └── object-storage.ts      # abstract ObjectStorage: put, get (null для неизвестного ключа), delete
├── infrastructure/
│   └── s3-object-storage.ts   # @aws-sdk/client-s3, forcePathStyle, создание бакета при старте
├── testing/
│   └── in-memory-object-storage.ts
└── storage.module.ts          # связывает порт с адаптером и экспортирует ObjectStorage
```

Правила модуля:

- Модуль хранит байты и не знает, кому они принадлежат. Права доступа проверяет контекст-потребитель до вызова порта, а сам модуль публичных адресов не выдаёт.
- Используется один бакет, а каждый потребитель владеет своим префиксом ключа: сейчас `avatars/<avatarId>.webp`, позже, например, `orgs/<orgId>/…`. Префикс упрощает навигацию и массовое удаление, но защитой не служит: защиту даёт проверка прав по записи в БД.
- Импорт `@aws-sdk/client-s3` вне `src/storage/` запрещён, потребители работают только с портом `ObjectStorage`.
- Выдача presigned URL для прямого скачивания больших файлов появится отдельным методом порта вместе с первым потребителем, которому она нужна. Сейчас такого потребителя нет.

**Почему не права S3.** Object ACL в AWS по умолчанию выключены и не рекомендуются. Политики бакета и IAM выдают права ключам доступа S3, а не участникам организаций Takt. Поэтому бакет закрыт целиком, ключ есть только у бэкенда, а права живут в приложении.

**Сервер.** В `docker-compose.development.yaml` добавляется сервис `rustfs` из образа `rustfs/rustfs@sha256:69bd3c4d8d79b74723bfd68c9fbd9085155d4d4b44a5a136d87502f3075cc68c` (версия 1.0.7), порты `9000` (S3 API) и `9001` (консоль, включается `RUSTFS_CONSOLE_ENABLE=true`), том `takt-rustfsdata`, учётные данные `takt` / `takt-secret` в переменных `RUSTFS_ACCESS_KEY` и `RUSTFS_SECRET_KEY`. Процесс в образе работает от пользователя с uid 10001, а `GET /health` на порту 9000 отвечает `200`. Адаптер `S3ObjectStorage` работает через `@aws-sdk/client-s3` с `forcePathStyle: true`, поэтому MinIO или Garage подключаются без правки кода.

**Переменные окружения**: `S3_ENDPOINT` (`http://localhost:9000`), `S3_REGION` (`us-east-1`), `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_BUCKET` (`takt-files`). Бакет создаётся адаптером при старте (`HeadBucket`, затем `CreateBucket`) с повторами. Ключ аватара строит контекст `profile` из `StoredAvatar` как `avatars/<avatarId>.webp`, где `avatarId` является UUID v7.

**Выдача через бэкенд**, а не presigned или публичный URL. Браузер работает с одним origin через прокси Vite, поэтому CORS и публичная политика бакета не нужны. Аватар закрыт сессией, а заголовки ответа контролирует бэкенд. Обратная сторона в том, что байты идут через Node, но WebP 256×256 весит 10–20 КБ и кешируется браузером навсегда.

**Обработка.** Порт `ImageProcessor.normalizeAvatar(bytes)` реализован адаптером на `sharp`:

```
sharp(input, { limitInputPixels: 40_000_000, failOn: 'error' })
  → metadata(): format ∈ {jpeg, png, webp}, иначе InvalidAvatarImageError
  → rotate()            // применяет EXIF-ориентацию
  → resize(256, 256, { fit: 'cover', position: 'attention' })
  → webp({ quality: 85 }) // sharp не переносит метаданные без withMetadata()
```

Клиент уже присылает квадрат 512×512 после обрезки, но сервер нормализует любой вход, потому что API можно вызвать напрямую. `limitInputPixels` защищает от «бомб» распаковки. Порядок в `UploadAvatarUseCase`: нормализовать, положить новый объект, сохранить агрегат, удалить прежний объект. Если удаление прежнего объекта упало, ошибка пишется в журнал, а запрос успешен, потому что лишний объект безвреден.

**Тесты.** `createTestApp` по умолчанию подменяет `ObjectStorage` на `InMemoryObjectStorage`, как `MailQueue` на `RecordingMailQueue`. Реальный RustFS нужен только integration-тесту адаптера `S3ObjectStorage`, который поднимает `GenericContainer` из `testcontainers` с тем же образом и ждёт ответа `GET /health` на порту 9000, а правила ключа проверяет unit-тест `ObjectKey`. Адаптер `sharp` проверяется unit-тестом на изображениях, которые тест создаёт тем же `sharp`, без бинарных фикстур в репозитории.

### D4. Контракты

Новая область `packages/contracts/src/profile/profile.ts`:

```ts
updateProfileRequestSchema = z.strictObject({
  name: userNameSchema.optional(), timezone: timezoneSchema.optional(),
  locale: localeSchema.optional(), theme: themeSchema.optional(),
}).refine(hasAtLeastOneField)

deleteAccountRequestSchema = z.strictObject({
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH).optional(),
  email: emailSchema.optional(),
}).refine(hasExactlyOneField)

PROFILE_ERROR_CODES = ['AVATAR_TOO_LARGE', 'AVATAR_INVALID_IMAGE',
  'DELETION_PASSWORD_INVALID', 'DELETION_EMAIL_MISMATCH', 'DELETION_REAUTH_REQUIRED']
AVATAR_MAX_BYTES = 5 * 1024 * 1024
AVATAR_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp']
AVATAR_SIZE_PX = 256
```

Изменения существующих схем аддитивные: в `apiErrorSchema` появляется `code: z.string().optional()`, в `signUpRequestSchema` появляется `locale: localeSchema.optional()`, а у `userAdditionalFields.locale` значение `input` становится `true` (тест соответствия полей сохраняется). Переименований и удалений нет, поэтому ни бэкенд, ни фронтенд не ломаются до своих задач.

### D5. Better Auth

- `additionalFields.locale` получает `input: true` и `validator: { input: localeSchema }`, значение по умолчанию остаётся `ru`.
- `mapProfileToUser` у GitHub читает из OAuth state кроме `timezone` ещё `locale` и проверяет его `localeSchema`, а при ошибке ставит `ru`. Фронтенд передаёт язык в `additionalData` так же, как таймзону.
- **Удалённый пользователь.** Хелпер `isDeletedUser(email | userId)` в модуле `auth` читает `deleted_at` через Prisma.
  - `hooks.before` для `/sign-in/email` отвечает `401 INVALID_EMAIL_OR_PASSWORD`, если пользователь удалён. Ответ совпадает с неверным паролем, поэтому факт удаления не раскрывается.
  - `databaseHooks.session.create.before` возвращает `false` для удалённого пользователя. Это второй рубеж для GitHub и любых будущих способов входа. Better Auth перенаправляет OAuth-callback на страницу входа с кодом ошибки, и интерфейс показывает общий текст из сценария «Прочие ошибки».
  - `sendResetPassword` и `sendVerificationEmail` не ставят письмо в очередь для удалённого пользователя, а ответ не меняется.
- Колбэки писем передают в сообщение `user.locale`.

### D6. Язык писем

`MailMessage` получает поле `locale` с `enum MailLocales { Ru = 'ru', En = 'en' }`. Тексты трёх писем лежат в домене почты словарём `mail-texts.ts` по языкам, без i18n-библиотеки на бэкенде: для трёх писем она добавила бы только зависимость. `toPayload()` пишет `locale`, а `fromPayload()` принимает задачу без `locale` как русскую, чтобы задачи, поставленные до изменения, не потерялись. Неизвестный язык отклоняется `InvalidMailMessageError`. Английские темы: «Confirm your email in Takt», «Reset your Takt password», «Confirm your email change in Takt».

### D7. Дизайн-токены (ADR 04)

Единственным источником токенов остаётся `app/styles.css`. Значения записываются в hex, а не в oklch, чтобы совпадать с PRD и проверяться тестом без конвертации цветовых пространств. Переменные shadcn получают значения из PRD 15.

| Переменная shadcn | Светлая | Тёмная | Источник |
| --- | --- | --- | --- |
| `--background` | `#F6F5F1` | `#0F0F14` | `paper` / `bg` |
| `--card`, `--popover` | `#FFFFFF` | `#17171F` | `n-0` / `surface` |
| `--foreground` | `#14141B` | `#EDEDF2` | `ink` / `text` |
| `--muted` | `#ECEBE6` | `#1F1F29` | `n-100` / `surface-raised` |
| `--muted-foreground` | **`#6B6A64`** | `#9A9AA8` | новый текстовый оттенок / `text-muted` |
| `--border`, `--input` | `#DEDCD5` | `#2A2A36` | `n-200` / `border` |
| `--border-strong` | **`#8C8A82`** | **`#6B6B7B`** | граница элементов управления, 3:1 на `card` |
| `--primary` | `#4F3FE6` | `#7C70FF` | `takt-indigo` |
| `--primary-foreground` | `#FFFFFF` | **`#0F0F14`** | белый на тёмном primary даёт 3.7:1 |
| `--ring` | `#4F3FE6` | `#7C70FF` | фокус |
| `--destructive` | **`#CE2C31`** | **`#FF6369`** | `#E5484D` как текст даёт 3.9:1 |
| `--destructive-foreground` | `#FFFFFF` | **`#0F0F14`** | белый на тёмном destructive даёт 2.9:1 |
| `--pulse` | `#22C79A` | `#2EE0AE` | только заливки и графика |
| `--success` / `--success-text` | `#22C79A` / **`#167A52`** | `#2EE0AE` / `#2EE0AE` | `#1FA971` как текст даёт 3.0:1 |
| `--warning` / `--warning-text` / `--warning-soft` | `#F5A524` / **`#8A5A00`** / `#FEF3DC` | `#F5A524` / `#F5C46B` / `#2A2214` | баннер подтверждения |
| `--avatar-1…8` | `#4F3FE6 #7C3AED #0F766E #0369A1 #BE123C #B45309 #15803D #4A4A52` | те же | фон инициалов под белый текст |

Жирным отмечены значения, которых нет в PRD. Они фиксируются в ADR 04 и в разделе 15.2 PRD как «текстовые оттенки».

**Контраст.** Тест `src/app/theme-contrast.test.ts` импортирует `./styles.css?raw`, разбирает блоки `:root` и `.dark` и считает контраст WCAG 2.1 для списка пар: `foreground/background`, `foreground/card`, `muted-foreground/background`, `muted-foreground/card`, `muted-foreground/muted`, `primary-foreground/primary`, `primary/card` (ссылки), `destructive/card`, `destructive-foreground/destructive`, `success-text/card`, `warning-text/warning-soft`, `white/avatar-N`, а для UI-пар порог 3:1: `ring/background`, `border-strong/card`. Сообщение об ошибке называет тему, пару и полученный контраст.

**Шрифты.** `@fontsource-variable/inter`, `@fontsource-variable/unbounded` и `@fontsource-variable/jetbrains-mono` (кириллица входит в пакеты) заменяют Geist. В `@theme`: `--font-sans: 'Inter Variable'`, `--font-display: 'Unbounded Variable'`, `--font-mono: 'JetBrains Mono Variable'`. Шкала PRD 15.3 совпадает с Tailwind (`text-xs` 12/16, `text-sm` 14/20, `text-base` 16/24, `text-xl` 20/28, `text-2xl` 24/32), а для Display 40/48 и Caption 11/16 добавляются утилиты `text-display` и `text-caption`. Цифры в интерфейсе получают `tabular-nums`.

**Радиусы.** `--radius: 0.625rem` (10px) уже задан, поэтому PRD `sm` 6px соответствует `rounded-sm`, `md` 10px соответствует `rounded-lg`, `lg` 14px соответствует `rounded-xl`. Тени PRD записываются в `--shadow-xs` (карточки) и `--shadow-lg` (поповеры и диалоги).

**Логотип** `shared/ui/logo.tsx`: inline SVG знака из четырёх штрихов высотой 6, 10, 18 и 8 из 20 единиц, третий штрих цвета `--pulse`, остальные `currentColor`, рядом слово `takt` шрифтом Unbounded 700. Варианты `mark` и `full`, доступное имя «Takt». Фавикон `public/favicon.svg` повторяет знак белым на `#4F3FE6`.

### D8. Движение только на CSS (ADR 04)

Токены движения в `@theme`: `--duration-micro: 140ms`, `--duration-panel: 200ms`, `--ease-soft: cubic-bezier(0.2, 0.8, 0.2, 1)`.

| Что анимируется | Приём | Длительность |
| --- | --- | --- |
| Hover, фокус, нажатие, смена цвета | `transition-colors`, `transition-[transform]` | micro, `ease-out` |
| Раскрытие формы в строке «Безопасности» | `shared/ui/expandable.tsx`: grid `grid-template-rows: 0fr → 1fr` с `transition`, у свёрнутого содержимого атрибут `inert` | panel, `--ease-soft` |
| Панель несохранённых изменений | всегда в DOM, `data-state=open/closed` переключает `translate-y` и `opacity`, у закрытой атрибут `inert` | panel |
| Диалоги, меню, поповеры | `data-state` Radix и классы `tw-animate-css` из shadcn (`fade-in`, `zoom-in-95`, `slide-in-from-top-2`) | panel |
| Уведомления | анимации `sonner` | библиотека |
| Смена раздела настроек | `<NavLink viewTransition>` React Router и `view-transition-name: settings-content` с fade и сдвигом на 8px | panel |
| Смена темы | `document.startViewTransition(applyTheme)`, crossfade корня | panel |
| Скелетон → содержимое, новый аватар, текст результата | `animate-in fade-in` на элементе с новым `key` | micro |
| Появление элемента из `display: none` | `@starting-style` и `transition-behavior: allow-discrete` | micro |

Браузер без View Transitions меняет раздел и тему мгновенно, без ошибки. Высота анимируется приёмом с grid, а не `interpolate-size`, потому что `interpolate-size` пока работает не во всех браузерах.

Глобальное правило в `styles.css` при `prefers-reduced-motion: reduce` ставит `animation-duration` и `transition-duration` в `0.01ms`, `animation-iteration-count: 1`, отключает `::view-transition-*` и `scroll-behavior: smooth`. Это закрывает и будущую анимацию Пульса.

### D9. i18n на react-i18next (ADR 05)

- `shared/i18n/` содержит экземпляр `i18next` с `initReactI18next`, словари `locales/{ru,en}/{common,auth,profile,security,account,errors}.json`, декларацию `CustomTypeOptions` с типом ресурсов из словаря `ru` и функцию `resolveGuestLocale(stored, navigatorLanguages)`. Словари подключаются статически, потому что их мало и lazy loading не окупается.
- Русские формы множественного числа задаются суффиксами `_one`, `_few`, `_many`, `_other`, английские суффиксами `_one`, `_other`. i18next выбирает форму через `Intl.PluralRules`.
- Тексты ошибок выбираются по коду: `authErrorText(code)` и `oauthErrorText(code)` возвращают ключ, а компонент переводит его через `t`. Сообщения Zod-схем форм в `model/` являются ключами i18n, а `FieldError` переводит их.
- `TOO_MANY_ATTEMPTS` переводится с числом минут, округлённым вверх из заголовка `Retry-After`. Клиент Better Auth читает заголовок в `fetchOptions.onError`.
- Компонент `LocaleSync` в `app` выбирает язык: у вошедшего пользователя язык профиля, у гостя `resolveGuestLocale`. Он вызывает `i18n.changeLanguage`, пишет язык в `localStorage['takt-locale']` и в `document.documentElement.lang`.
- Inline-скрипт в `index.html` ставит `lang` и тему до загрузки бандла (D10).
- `renderWithProviders(route, { locale })` инициализирует i18n языком `ru` по умолчанию, поэтому существующие тесты продолжают искать элементы по русским именам.
- Тест `shared/i18n/locales.test.ts` сравнивает наборы ключей словарей с учётом разных суффиксов множественного числа и проверяет, что значения не пустые.
- Даты и смещения часовых поясов форматируются через `Intl` с текущим языком.

**Альтернативы.** Paraglide даёт типобезопасные функции и меньший бандл, но перезагружает страницу при смене языка по умолчанию, а ICU-плюрализация в нём подключается плагином. Lingui требует Babel или SWC для макросов, а `@vitejs/plugin-react` 6 работает на oxc. react-i18next стоит около 17 КБ, но хорошо известен агентам-исполнителям и переключает язык без перезагрузки.

### D10. Тема

- Контекст темы переезжает из `app/theme-provider.tsx` в `shared/lib/theme/`, чтобы фичи могли вызывать `useTheme()` без импорта `app`.
- Inline-скрипт в `index.html` до загрузки бандла читает `localStorage['takt-theme']` и `takt-locale`, ставит класс `dark` по теме или по `prefers-color-scheme` и атрибут `lang`. Это устраняет мигание при перезагрузке.
- У вошедшего пользователя `ThemeProvider` после загрузки `currentUser` принимает `user.theme` и пишет его в `localStorage`, поэтому следующая перезагрузка сразу показывает верную тему. У гостя тема хранится только в `localStorage`.
- Фича `change-appearance` меняет тему оптимистично: сразу применяет её, отправляет `PATCH /api/me` и при ошибке возвращает прежнее значение. Переключатель темы в меню пользователя использует ту же мутацию. Гостевая кнопка темы меняет только `localStorage`.
- Подписка на `matchMedia('(prefers-color-scheme: dark)')` сохраняется для варианта «Как в системе».

### D11. Фронтенд: слои и слайсы FSD

| Слой | Слайс | Что внутри | Статус |
| --- | --- | --- | --- |
| app | — | `routes.tsx` (маршруты `/me/*`), `app-layout.tsx` (шапка, баннер, `Outlet`), `guest-layout.tsx` (раскладка с брендовой панелью), `providers.tsx` (i18n, тема, `Toaster`), `locale-sync.tsx`, `styles.css`, `theme-contrast.test.ts` | правка |
| pages | `onboarding` | экран приветствия | переделка |
| pages | `settings-profile`, `settings-appearance`, `settings-security`, `settings-account` | компоновка виджета раздела | новые |
| pages | `login`, `signup`, `forgot`, `reset` | вёрстка по каркасу, i18n | правка |
| widgets | `app-header` | логотип, меню пользователя (аватар, имя, email, «Настройки», тема, «Выйти») | новый |
| widgets | `settings-shell` | заголовок «Настройки», навигация списком или вкладками, контейнер с `view-transition-name` | новый |
| widgets | `profile-settings` | карточка аватара и форма профиля | новый |
| widgets | `appearance-settings` | карточки темы и языка | новый |
| widgets | `security-settings` | строки email, пароля и способов входа с раскрытием | переделка |
| widgets | `account-settings` | опасная зона | новый |
| features | `update-profile` | форма имени и часового пояса, панель сохранения, блокировка ухода, мутация | новый |
| features | `change-appearance` | выбор темы и языка, оптимистичная мутация | новый |
| features | `upload-avatar` | выбор файла, проверка, диалог обрезки, `lib/crop-image.ts`, мутация | новый |
| features | `remove-avatar` | подтверждение и мутация | новый |
| features | `delete-account` | диалог подтверждения и мутация | новый |
| features | `switch-locale` | переключатель языка для гостя | новый |
| features | `change-email`, `change-password`, `link-github`, `email-verification`, `sign-*`, `forgot-password`, `reset-password` | i18n, вёрстка, новые callback-адреса | правка |
| entities | `user` | `UserAvatar` (фото или инициалы), `model/initials.ts`, `model/avatar-color.ts` | новый |
| entities | `session` | `currentUserQuery` без изменений, тексты ошибок возвращают ключи | правка |
| shared | `ui` | компоненты shadcn `avatar`, `dialog`, `alert-dialog`, `dropdown-menu`, `sonner`, `popover`, `command`, `toggle-group`, `slider`, `skeleton`, `tabs`; свои `logo`, `expandable`, `sticky-action-bar` | правка |
| shared | `i18n`, `lib/theme`, `lib/timezones.ts` | D9, D10, список часовых поясов со смещениями | новые |

**Callback-адреса.** Подтверждение email из формы регистрации и из баннера ведёт на `/me/profile?emailVerified=true`, смена email ведёт на `/me/security`, привязка GitHub (`callbackURL` и `errorCallbackURL`) ведёт на `/me/security`. Вход и регистрация через GitHub по-прежнему ведут на `/onboarding`.

**Часовые пояса.** `shared/lib/timezones.ts` строит список из `Intl.supportedValuesOf('timeZone')` и `UTC`, добавляет смещение через `Intl.DateTimeFormat(locale, { timeZone, timeZoneName: 'longOffset' })` и сортирует по смещению, а затем по имени. Поиск идёт без учёта регистра по имени, где `_` и `/` считаются пробелами, поэтому «new york» находит `America/New_York`. Выбор сделан на `Popover` и `Command` из shadcn, а около 420 пунктов не требуют виртуализации.

**Обрезка аватара.** `react-easy-crop` с `cropShape="round"`, `aspect={1}`, ползунком `Slider` для масштаба от 1 до 3 и управлением стрелками. `lib/crop-image.ts` рисует область на `canvas` 512×512 и вызывает `toBlob('image/webp', 0.9)`. В jsdom нет `canvas`, поэтому компонентный тест подменяет модуль `crop-image` через `vi.mock`. Это обход ограничения окружения, а реальную обрезку проверяет e2e.

**Блокировка ухода.** `useBlocker` React Router срабатывает, когда форма профиля изменена, и показывает `AlertDialog` «Уйти без сохранения?» с кнопками «Остаться» и «Уйти». Для закрытия вкладки ставится обработчик `beforeunload`.

**Уведомления.** `Toaster` из `sonner` показывается справа снизу на ширине от 768 px и сверху по центру на меньшей ширине, время показа 4 секунды.

### D12. UX: экраны и состояния

Макеты ниже задают структуру, иерархию и поведение. Отступы следуют сетке 4px, цвета берутся только из токенов D7. `▌` обозначает текущий пункт навигации, `[ … ]` кнопку, `(…)` поле или переключатель.

#### Брейкпоинты

| Ширина | Каркас вошедшего | Настройки | Гостевые страницы |
| --- | --- | --- | --- |
| ≥ 1024 | шапка 56px, контент `max-w-5xl` по центру | навигация слева 200px, контент `max-w-2xl` | брендовая панель 45% слева, форма справа |
| 768–1023 | то же | навигация слева 176px | без панели, карточка 400px по центру |
| < 768 | шапка 52px, поля 16px | вкладки сверху с горизонтальной прокруткой и липкой позицией под шапкой | логотип над карточкой во всю ширину |

#### Каркас вошедшего пользователя и меню

```
≥768 ┌──────────────────────────────────────────────────────────────────┐
     │ ▁▃▇▂ takt                                            ( AK ▾ )    │ 56px, border-b
     ├──────────────────────────────────────────────────────────────────┤
     │ ⚠ Email не подтверждён. Проверьте почту anna@example.com         │ warning-soft,
     │                                    [Отправить письмо ещё раз]    │ slide-down 200ms
     ├──────────────────────────────────────────────────────────────────┤
     │                          <Outlet />                              │
     └──────────────────────────────────────────────────────────────────┘

меню пользователя (DropdownMenu, align end, 240px, zoom-in-95 + fade 200ms)
                                          ┌──────────────────────────┐
                                          │ (AK) Анна Ковалёва       │
                                          │      anna@example.com    │
                                          ├──────────────────────────┤
                                          │ ⚙  Настройки             │
                                          │ ◐  Тема  [☀][☾][▣]       │ ToggleGroup
                                          ├──────────────────────────┤
                                          │ ⎋  Выйти                 │
                                          └──────────────────────────┘
<768: баннер в две строки, кнопка во всю ширину; меню выравнивается по правому краю экрана.
```

Кнопка «Отправить письмо ещё раз» на время запроса показывает спиннер и недоступна. После успеха текст баннера плавно сменяется на «Письмо отправлено на anna@example.com» (fade, micro). Баннер скрывается анимацией сворачивания после подтверждения email.

#### Гостевые страницы

```
≥1024 ┌───────────────────────────┬──────────────────────────────────────┐
      │ ▁▃▇▂ takt                 │                    [RU ▾] [◐]        │
      │                           │                                      │
      │  Ритм                     │      ┌──────────────────────────┐    │
      │  вашей команды            │      │ Вход                     │ H1 │
      │  (Unbounded, Display)     │      │ (Email               )   │    │
      │                           │      │ (Пароль          👁  )   │    │
      │  ~~~~~~╱╲~~~~~~~~~~~~     │      │ ☐ Запомнить меня         │    │
      │  кардиограмма pulse,      │      │ [         Войти        ] │    │
      │  статичная линия          │      │ Забыли пароль?           │    │
      │                           │      │ ───────── или ─────────  │    │
      │  muted-text подпись       │      │ [  Войти через GitHub  ] │    │
      │                           │      │ Нет аккаунта? Регистрация│    │
      │  bg: n-100 / surface      │      └──────────────────────────┘    │
      └───────────────────────────┴──────────────────────────────────────┘

<768  ┌──────────────────────────────┐
      │ ▁▃▇▂ takt       [RU ▾] [◐]   │
      │ ┌──────────────────────────┐ │
      │ │ Вход                     │ │ карточка во всю ширину, поля 16px
      │ │ …                        │ │
      │ └──────────────────────────┘ │
      └──────────────────────────────┘
```

Карточка появляется с `fade-in slide-in-from-bottom-2` (panel). Переход между `/login` и `/signup` идёт через view transition карточки. Ошибка сервера появляется над кнопкой в `Alert` с `fade-in`, ошибки полей появляются под полем. Сообщения «Аккаунт удалён» и «Пароль изменён. Войдите с новым паролем» показываются над формой в `Alert` нейтрального вида.

#### Экран приветствия `/onboarding`

```
┌──────────────────────────────────────────────────────────────┐
│  Здравствуйте, Анна!                 (Unbounded 32/40)       │
│  Скоро здесь появятся организации и проекты   (muted)        │
│                                                              │
│  ┌──────────────────────────────────────────────────────┐    │
│  │ (AK)  Заполните профиль                              │    │
│  │       Добавьте фото, проверьте часовой пояс и язык   │    │
│  │                              [Перейти в настройки →] │    │
│  └──────────────────────────────────────────────────────┘    │
└──────────────────────────────────────────────────────────────┘
```

Пока `currentUser` грузится, заголовок и карточка заменены скелетонами той же высоты.

#### Каркас настроек

```
≥768 ┌──────────────────────────────────────────────────────────────┐
     │ Настройки                                        (H1)        │
     │                                                              │
     │ ▌Профиль         ┌─ view-transition: settings-content ─────┐ │
     │  Оформление      │                                         │ │
     │  Безопасность    │   <Outlet /> раздела                    │ │
     │  Аккаунт         │                                         │ │
     │  (nav, sticky    │                                         │ │
     │   top: 72px)     └─────────────────────────────────────────┘ │
     └──────────────────────────────────────────────────────────────┘

<768 ┌──────────────────────────────────┐
     │ Настройки                        │
     │ [Профиль][Оформление][Безопасн…→ │ вкладки, sticky под шапкой,
     │ ──────────                       │ активная вкладка подчёркнута
     │ <Outlet />                       │ и прокручена в видимую область
     └──────────────────────────────────┘
```

Ссылки навигации имеют `aria-current="page"`. Пункт «Аккаунт» окрашен как обычный, опасность обозначается только внутри раздела.

#### Раздел «Профиль» `/me/profile`

```
┌─ Фото ─────────────────────────────────────────────────────────┐
│  ┌──────┐  Фото профиля                                        │
│  │  AK  │  JPEG, PNG или WebP до 5 МБ          (muted, small)  │
│  │ 80px │  [Загрузить фото]  [Удалить фото]                    │
│  └──────┘  («Удалить» скрыта, если аватара нет)                │
└────────────────────────────────────────────────────────────────┘
┌─ Личные данные ────────────────────────────────────────────────┐
│  Имя                                                           │
│  (Анна Ковалёва                                          )     │
│  Email                                                         │
│  anna@example.com                              Изменить →      │ ссылка на /me/security
│  Часовой пояс                                                  │
│  (Europe/Moscow                     UTC+03:00              ▾)  │
│  [Определить автоматически]  (ghost, small)                    │
└────────────────────────────────────────────────────────────────┘

выбор часового пояса (Popover на ширину поля, max-h 320px)
  ┌────────────────────────────────────────────┐
  │ 🔍 (Поиск города или пояса       )         │
  │ ────────────────────────────────────────── │
  │  Asia/Tokyo                     UTC+09:00  │
  │ ✓Europe/Moscow                  UTC+03:00  │
  │  …                                         │
  │  Ничего не найдено   (пустое состояние)    │
  └────────────────────────────────────────────┘

панель несохранённых изменений (fixed, bottom 16px, по центру колонки контента,
max-w-2xl, card + shadow-lg, slide-up 200ms; <768: во всю ширину, bottom 0)
  ╔════════════════════════════════════════════════════════════╗
  ║ Есть несохранённые изменения      [Отменить] [Сохранить]   ║
  ╚════════════════════════════════════════════════════════════╝
```

Состояния раздела:

| Состояние | Вид | Переход |
| --- | --- | --- |
| Первая загрузка | скелетоны: круг 80px, три строки полей; `aria-busy="true"` | fade-in содержимого |
| Чистая форма | панель скрыта и `inert` | — |
| Изменена | панель выезжает снизу | slide-up, panel |
| Ошибка поля | текст под полем, у поля `aria-invalid`, «Сохранить» недоступна | fade-in, micro |
| Отправка | «Сохранить» со спиннером, поля `readOnly` | — |
| Успех | уведомление «Профиль сохранён», панель уезжает, имя в шапке обновлено | slide-down, panel |
| Ошибка сервера | уведомление «Не удалось сохранить профиль», панель остаётся | — |
| Уход со страницы | `AlertDialog` «Уйти без сохранения?» [Остаться] [Уйти] | zoom-in, panel |

Удаление фото открывает `AlertDialog` «Удалить фото?» с кнопками «Отмена» и «Удалить». После удаления аватар плавно сменяется инициалами.

#### Диалог обрезки аватара

```
┌─ Новое фото ─────────────────────────────────┐ Dialog 440px (<768: во всю ширину,
│  ┌─────────────────────────────────────────┐ │ прижат к низу экрана)
│  │ ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░ │ │
│  │ ░░░░░░░░░╭───────────────╮░░░░░░░░░░░░░ │ │ круглая рамка 280px,
│  │ ░░░░░░░░░│   фото        │░░░░░░░░░░░░░ │ │ фото перетаскивается
│  │ ░░░░░░░░░╰───────────────╯░░░░░░░░░░░░░ │ │
│  └─────────────────────────────────────────┘ │
│  −  ●───────────────────  +   Масштаб       │ Slider, стрелки и колесо
│  (ошибка сервера: Alert, fade-in)            │
│                        [Отмена] [Сохранить]  │ «Сохранить» со спиннером
└──────────────────────────────────────────────┘
```

#### Раздел «Оформление» `/me/appearance`

```
┌─ Тема ─────────────────────────────────────────────────────────┐
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐          │ RadioGroup из карточек,
│  │ ▭▭▭ светлая  │  │ ▬▬▬ тёмная   │  │ ▭▬ система   │          │ мини-превью интерфейса
│  │   миниатюра  │  │   миниатюра  │  │  половинки   │          │ нарисовано токенами
│  │ ◉ Светлая    │  │ ○ Тёмная     │  │ ○ Как в сист.│          │ выбранная: ring primary
│  └──────────────┘  └──────────────┘  └──────────────┘          │ <768: столбик
└────────────────────────────────────────────────────────────────┘
┌─ Язык ─────────────────────────────────────────────────────────┐
│  [ Русский | English ]          ToggleGroup, single            │
│  Язык интерфейса и писем        (muted)                        │
└────────────────────────────────────────────────────────────────┘
```

Выбор применяется сразу: тема меняется через view transition, язык меняется без перезагрузки, и тексты раздела обновляются на месте. При ошибке выбор возвращается, и показывается уведомление «Не удалось сохранить настройку».

#### Раздел «Безопасность» `/me/security`

```
┌─ Вход в аккаунт ───────────────────────────────────────────────┐
│  Email                                                         │
│  anna@example.com · подтверждён ✓             [Изменить]       │
│  ┌ Expandable ──────────────────────────────────────────────┐  │
│  │ (Новый email                      )                      │  │ раскрыт: высота 0fr→1fr,
│  │ Мы отправим ссылку для подтверждения   (muted)           │  │ фокус в первое поле
│  │                              [Отмена] [Отправить ссылку] │  │
│  └──────────────────────────────────────────────────────────┘  │
│ ─────────────────────────────────────────────────────────────  │
│  Пароль                                                        │
│  ••••••••                                     [Изменить]       │ без пароля:
│                                                                │ «Пароль не задан» [Задать пароль]
│ ─────────────────────────────────────────────────────────────  │
│  Способы входа                                                 │
│  🔑 Пароль                                                     │
│  ⌥ GitHub                         [Привязать GitHub]           │ скрыта, если привязан
│  (Alert ошибки привязки, если вернулись с кодом)               │ или выключен
└────────────────────────────────────────────────────────────────┘
```

Одновременно раскрыта одна форма. Раскрытие другой сворачивает первую и сбрасывает её поля. После успешной смены пароля форма сворачивается и показывается уведомление «Пароль изменён». После запроса смены email форма сворачивается и показывается уведомление «Проверьте почту, чтобы подтвердить смену email». После «Задать пароль» строка показывает «Письмо отправлено на {email}».

#### Раздел «Аккаунт» `/me/account`

```
┌─ Удаление аккаунта ──────────────────────── border destructive/40 ─┐
│  Аккаунт будет удалён, и вы не сможете войти в Takt.               │
│  Адрес anna@example.com нельзя будет использовать для регистрации. │
│                                           [Удалить аккаунт]        │ variant destructive
└────────────────────────────────────────────────────────────────────┘

диалог (AlertDialog, 440px)
┌─ Удалить аккаунт? ─────────────────────────────────┐
│ Это действие нельзя отменить.                      │
│ Введите пароль, чтобы подтвердить     │ без пароля: Введите email
│ (Пароль                        👁 )   │ (anna@example.com        )
│ Неверный пароль           (ошибка под полем)       │
│                         [Отмена] [Удалить аккаунт] │ недоступна, пока поле пустое
└────────────────────────────────────────────────────┘
ошибка DELETION_REAUTH_REQUIRED: поле заменяется текстом
«Войдите заново, чтобы удалить аккаунт» и кнопкой [Войти заново]
```

После `204` очищается кеш TanStack Query, и открывается `/login?accountDeleted=1` с сообщением «Аккаунт удалён».

### D13. Документы

- **ADR 04 «Дизайн-токены и движение»**: таблица D7, текстовые оттенки и причина их появления, список пар контраста, шрифты, CSS-only движение из D8 и отказ от `motion`, правило `prefers-reduced-motion`.
- **ADR 05 «i18n на react-i18next»**: выбор и альтернативы из D9, структура словарей, плюрализация, язык гостя и пользователя, словари писем на бэкенде из D6.
- **ADR 06 «Объектное хранилище»**: модуль платформы `src/storage/` с портом `ObjectStorage` и его правила из D3, один бакет с префиксами потребителей, права доступа в приложении вместо ACL и политик S3, presigned URL как будущий метод порта, RustFS из образа `rustfs/rustfs` и причина (официальный MinIO CE не публикует образы с октября 2025 года и находится в режиме поддержки, образы MinIO на Docker Hub и quay.io требуют авторизации, а реестр Chainguard `cgr.dev` недоступен из сети разработчика), выдача аватаров через бэкенд, альтернативы (MinIO из образа Chainguard, Garage, bytea, диск).
- **ADR 00**: открытые вопросы закрываются ссылками на ADR 04 и 05, в таблицу портов добавляются RustFS `9000` и `9001`, правило 6 уточняется способами подтверждения удаления и известным ограничением без лимита попыток.
- **PRD**: в 14.1 `/me` заменяется на `/me/profile | appearance | security | account`, в 15.2 добавляются текстовые оттенки, в 15.8 упоминается `styles.css` как единый источник, журнал получает версию 1.6.
- **`CLAUDE.md`**: в `apps/backend` описывается контекст `profile` и убирается фраза об отложенном профиле, а модуль `src/storage/` описывается как третий модуль платформы со слоями внутри, через порт `ObjectStorage` которого все контексты сохраняют файлы; в `apps/frontend` добавляются правила «строки только через `t()`», «движение только по D8» и «цвета только из токенов», в корневом файле `infra:up` упоминает RustFS.

## Risks / Trade-offs

- [RustFS моложе MinIO, и его совместимость с S3 может иметь пробелы] → адаптер использует только `HeadBucket`, `CreateBucket`, `PutObject`, `GetObject` и `DeleteObject`, integration-тест проверяет их на том же образе, что и `docker-compose.development.yaml`, а замена сервера не требует правки кода. Адаптер создаёт бакет с повторами при старте, потому что сервер может принять соединение раньше, чем будет готов.
- [`sharp` является нативной зависимостью] → у него есть готовые бинарники для linux-x64 и glibc, а CI работает на Ubuntu. Если установка упадёт, pnpm нужно разрешить сборку пакета в `onlyBuiltDependencies`.
- [Email удалённого пользователя занят навсегда] → это осознанное решение. Восстановление или анонимизация потребуют отдельного изменения, а запись удалённого пользователя остаётся в БД.
- [Хук `session.create.before` и OAuth-callback Better Auth 1.7.29 могут вернуть код ошибки, которого нет в `OAUTH_ERROR_CODES`] → интерфейс показывает общий текст, а integration-тест фиксирует фактический редирект.
- [Перевод всех строк на ключи затрагивает каждый файл фронтенда и может сломать тесты, которые ищут текст] → `renderWithProviders` по умолчанию использует `ru`, а словарь `ru` содержит текущие строки без изменений.
- [View Transitions поддерживаются не во всех браузерах] → без поддержки смена мгновенная, функциональность не зависит от анимации.
- [Inline-скрипт в `index.html` противоречит будущему CSP без `unsafe-inline`] → скрипт маленький и статический, при появлении CSP для него добавляется хеш.
- [Пароль подтверждения удаления можно перебирать с украденной сессией, потому что `DELETE /api/me` не проходит через лимитер Better Auth] → риск такой же, как у смены пароля, и в этом изменении отдельный лимит не вводится. Ограничение записывается в ADR 00 рядом с правилом 6, чтобы общий лимит чувствительных операций закрыл его позже.

## Migration Plan

1. `pnpm infra:up` поднимает новый сервис `rustfs`. Разработчику нужно один раз выполнить команду после обновления, а в CI она уже выполняется перед e2e.
2. Новые переменные `S3_*` имеют значения по умолчанию для локального RustFS, поэтому `.env.development` менять не нужно. Шаблон `.env.example` дополняется.
3. Миграция БД не нужна. Пользователи с аватаром GitHub продолжают его видеть.
4. Задачи писем, поставленные до изменения, отправляются на русском (D6).
5. Откат: удаление модулей `profile` и `storage` и сервиса `rustfs` не затрагивает данные пользователей, а загруженные аватары перестают отдаваться и показываются инициалами.

## Test seams

Уровни: «контракты» (тест схемы в `@takt/contracts`), «domain unit» (агрегат или value object без моков), «use case unit» (use case на fake-адаптерах из `testing/`), «backend integration» (supertest через `createTestApp()` или адаптер на PostgreSQL и RustFS в Testcontainers), «frontend component» (Testing Library и MSW), «e2e» (Playwright с Mailpit и RustFS).

| Требование | Сценарии | Workspace | Публичный интерфейс | Уровень |
| --- | --- | --- | --- | --- |
| user-profile: Изменение профиля | Недопустимые значения отклоняются, Пустой запрос отклоняется, Email и аватар этим запросом не меняются | contracts | `updateProfileRequestSchema.safeParse` | контракты |
| user-profile: Изменение профиля | Изменение имени и темы, Недопустимые значения отклоняются | backend | `UserProfile.rename`, `changeTimeZone`, `changeLocale`, `changeTheme`; `DisplayName`, `TimeZone` | domain unit |
| user-profile: Изменение профиля | Изменение имени и темы | backend | `UpdateProfileUseCase.execute` на `InMemoryUserProfileRepository` | use case unit |
| user-profile: Изменение профиля | все сценарии | backend | `PATCH /api/me`, затем `GET /api/me` | backend integration |
| user-profile: Загрузка аватара | Повторная загрузка заменяет аватар | backend | `UserProfile.replaceAvatar` возвращает прежний `StoredAvatar` | domain unit |
| user-profile: Загрузка аватара | Успешная загрузка, Повторная загрузка заменяет аватар | backend | `UploadAvatarUseCase.execute` на `InMemoryObjectStorage` и `FakeImageProcessor` | use case unit |
| user-profile: Загрузка аватара | Успешная загрузка, Метаданные не сохраняются, Файл не является изображением | backend | `SharpImageProcessor.normalizeAvatar` | domain unit (адаптер без внешних систем) |
| user-profile: Загрузка аватара | все сценарии | backend | `PUT /api/me/avatar` multipart, затем `GET` адреса аватара | backend integration |
| user-profile: Удаление аватара | все сценарии | backend | `UserProfile.removeAvatar`; `DELETE /api/me/avatar` | domain unit, backend integration |
| user-profile: Выдача аватара | все сценарии | backend | `GET /api/avatars/:avatarId` | backend integration |
| user-profile: Выдача аватара | Аватар отдаётся с заголовками, Неизвестный аватар | backend | `S3ObjectStorage.put`, `get`, `delete` на RustFS в Testcontainers | backend integration |
| user-profile: Выдача аватара | Неизвестный аватар | backend | `ObjectKey.of` отклоняет `..`, ведущий `/` и недопустимые символы | domain unit |
| user-profile: Аватар по инициалам | все сценарии | frontend | `UserAvatar` из `@/entities/user` | frontend component |
| user-profile: Раздел «Профиль» в настройках | все сценарии | frontend | страница `/me/profile` через `renderWithProviders` | frontend component |
| user-profile: Панель несохранённых изменений | все сценарии | frontend | страница `/me/profile` с MSW `PATCH /api/me` | frontend component |
| user-profile: Панель несохранённых изменений | Сохранение имени | e2e | правка имени на `/me/profile` и имя в меню после перезагрузки | e2e |
| user-profile: Загрузка аватара в интерфейсе | все сценарии | frontend | `UploadAvatar` и `RemoveAvatar` на `/me/profile`, `crop-image` подменён | frontend component |
| user-profile: Загрузка аватара в интерфейсе | Загрузка с обрезкой, Удаление фото | e2e | `setInputFiles` PNG, «Сохранить» в диалоге, `img` в шапке отдаёт `200` | e2e |
| user-profile: Раздел «Оформление» в настройках | Смена темы, Смена языка, Ошибка сохранения | frontend | страница `/me/appearance` с MSW | frontend component |
| user-profile: Раздел «Оформление» в настройках | Тема следует за пользователем | e2e | смена темы и вход во втором контексте браузера | e2e |
| account-deletion: Удаление аккаунта | Запрос без сессии | contracts | `deleteAccountRequestSchema.safeParse` (одно поле из двух) | контракты |
| account-deletion: Удаление аккаунта | Успешное удаление | backend | `UserProfile.delete`; `DeleteAccountUseCase.execute` | domain unit, use case unit |
| account-deletion: Удаление аккаунта | все сценарии | backend | `DELETE /api/me`, состояние `users` и `sessions` через Prisma, `POST /api/auth/sign-up/email` | backend integration |
| account-deletion: Подтверждение удаления паролем | все сценарии | backend | `UserProfile.delete(PasswordProof)` | domain unit |
| account-deletion: Подтверждение удаления паролем | Неверный пароль | backend | `DELETE /api/me` с `Argon2PasswordVerifier` | backend integration |
| account-deletion: Подтверждение удаления без пароля | все сценарии | backend | `UserProfile.delete(EmailProof)` с `now` и `sessionCreatedAt` | domain unit |
| account-deletion: Подтверждение удаления без пароля | Старая сессия | backend | `DELETE /api/me` после сдвига `sessions.created_at` через Prisma | backend integration |
| account-deletion: Удалённый пользователь не входит | все сценарии | backend | `POST /api/auth/sign-in/email`, OAuth-поток из `test/github-oauth.ts`, `POST /api/auth/request-password-reset` с `RecordingMailQueue` | backend integration |
| account-deletion: Раздел «Аккаунт» в настройках | все сценарии | frontend | страница `/me/account` с MSW `DELETE /api/me` | frontend component |
| account-deletion: Раздел «Аккаунт» в настройках | Удаление с паролем | e2e | удаление из `/me/account`, сообщение на `/login`, отказ входа | e2e |
| localization: Языки интерфейса | Словари совпадают по ключам | frontend | словари `shared/i18n/locales` | frontend component (unit-тест словарей) |
| localization: Языки интерфейса | Ошибка сервера на английском | frontend | страница `/login` с `locale: 'en'` и MSW | frontend component |
| localization: Язык гостя | Язык браузера, Неподдерживаемый язык браузера | frontend | `resolveGuestLocale(stored, navigatorLanguages)` | frontend component (unit-тест функции) |
| localization: Язык гостя | Переключатель языка | frontend | `SwitchLocale` на `/login` | frontend component |
| localization: Язык гостя | Язык браузера | e2e | контекст Playwright с `locale: 'en-US'` открывает `/login` | e2e |
| localization: Язык вошедшего пользователя | все сценарии | frontend | `renderWithProviders` с пользователем `locale: 'en'` в MSW, затем выход | frontend component |
| localization: Атрибут языка документа | Смена языка меняет атрибут | frontend | `document.documentElement.lang` после переключения | frontend component |
| localization: Плюрализация | все сценарии | frontend | форма входа с MSW `429` и `Retry-After` 60, 180, 900 | frontend component |
| ui-foundation: Контраст токенов | все сценарии | frontend | `app/theme-contrast.test.ts` по `styles.css?raw` | frontend component (unit-тест токенов) |
| ui-foundation: Применение темы | Системная тема меняется вместе с системой, Тема гостя | frontend | `ThemeProvider` с подменой `matchMedia`, гостевая кнопка темы | frontend component |
| ui-foundation: Применение темы | Тема без мигания | e2e | `page.route` отменяет загрузку бандла, класс `dark` у `html` уже стоит | e2e |
| ui-foundation: Движение | Уменьшение движения | e2e | `page.emulateMedia({ reducedMotion: 'reduce' })`, вычисленная длительность анимации диалога | e2e |
| ui-foundation: Каркас страниц вошедшего пользователя | все сценарии | frontend | `AppHeader` на `/onboarding` | frontend component |
| ui-foundation: Каркас гостевых страниц | все сценарии | e2e | `/login` при ширине 1280 и 390 px | e2e |
| ui-foundation: Адаптивность | Нет горизонтальной прокрутки | e2e | `scrollWidth ≤ innerWidth` для всех страниц на трёх ширинах | e2e |
| ui-foundation: Логотип и фавикон | Логотип доступен | frontend | `Logo` и `AppHeader` | frontend component |
| access-control: Экран приветствия | все сценарии | frontend | страница `/onboarding` | frontend component |
| access-control: Страницы настроек профиля | все сценарии | frontend | маршруты `/me`, `/me/security` через `renderWithProviders` | frontend component |
| account-credentials: Привязка GitHub из сессии | все сценарии | frontend | `LinkGithubButton` передаёт `callbackURL` и `errorCallbackURL` `/me/security` | frontend component |
| account-credentials: Раздел «Безопасность» в настройках | все сценарии | frontend | страница `/me/security` с MSW | frontend component |
| account-credentials: Раздел «Безопасность» в настройках | Ошибки форм | e2e | существующие сценарии смены email и пароля на `/me/security` | e2e |
| email-verification: Подтверждение email по ссылке | все сценарии | frontend | форма регистрации и баннер передают `callbackURL` `/me/profile?emailVerified=true` | frontend component |
| email-verification: Подтверждение email по ссылке | Успешное подтверждение | e2e | ссылка из Mailpit открывает `/me/profile` и уведомление | e2e |
| email-verification: Статус подтверждения в интерфейсе | все сценарии | frontend | `AppLayout` на `/onboarding` и `/me/profile?emailVerified=…` | frontend component |
| mail-delivery: Состав писем | все сценарии | backend | `render()` производных `MailMessage` с `MailLocales`; `MailMessage.fromPayload` | domain unit |
| mail-delivery: Состав писем | Письмо на английском | backend | регистрация с `locale: 'en'`, тема письма в `RecordingMailQueue` | backend integration |
| authentication: Регистрация по email и паролю | Язык из запроса регистрации, Неизвестный язык отклоняется | contracts | `signUpRequestSchema.safeParse` | контракты |
| authentication: Регистрация по email и паролю | Профиль заполняется значениями по умолчанию, Язык из запроса регистрации, Неизвестный язык отклоняется | backend | `POST /api/auth/sign-up/email`, затем `GET /api/me` | backend integration |
| authentication: Регистрация через GitHub | Успешная регистрация, Неизвестный или пустой язык | backend | OAuth-поток из `test/github-oauth.ts` с `additionalData.locale` | backend integration |
| authentication: Форма регистрации | Успешная регистрация из формы, Регистрация через GitHub из формы | frontend | `SignUpForm` и кнопка GitHub с MSW, проверка тела запроса | frontend component |
| authentication: Форма входа | Неверные данные, Превышен лимит попыток | frontend | страница `/login` с MSW | frontend component |
| authentication: Выход | Выход из интерфейса | frontend | пункт «Выйти» в меню `AppHeader` | frontend component |
| authentication: Выход | Выход из интерфейса | e2e | существующий сценарий выхода через меню | e2e |
