---
id: 04
title: Дизайн-токены в styles.css и движение только на CSS
status: accepted
date: 2026-12-12
deciders: [mikhail]
tags: [frontend]
supersedes: []
superseded_by: null
---

# 04. Дизайн-токены в styles.css и движение только на CSS

## Контекст

Раздел 15 PRD описывает дизайн-код: цвета, шрифты, радиусы, тени и движение. Фронтенд при этом работал на нейтральной теме shadcn со шрифтом Geist, и ADR 00 оставил перенос токенов открытым вопросом. Следующие изменения M1 строят экраны на этом фундаменте, поэтому его нужно зафиксировать один раз.

Две проблемы мешают взять значения PRD как есть:

- Часть цветов PRD не проходит контраст WCAG AA, которого требует раздел 15.2. Например, `#E5484D` как текст на белом даёт 3.9:1, `#1FA971` даёт 3.0:1, а белый текст на тёмном primary `#7C70FF` даёт 3.7:1.
- Тема хранилась только в `localStorage` и применялась после монтирования React, поэтому при перезагрузке страница мигала.

## Решение

### Единый источник токенов

Единственным источником токенов служит `apps/frontend/src/app/styles.css`. Переменные shadcn получают значения из PRD, а значения записываются в hex, а не в oklch, чтобы совпадать с PRD и проверяться тестом без конвертации цветовых пространств.

| Переменная shadcn | Светлая | Тёмная | Источник |
| --- | --- | --- | --- |
| `--background` | `#F6F5F1` | `#0F0F14` | `paper` / `bg` |
| `--card`, `--popover` | `#FFFFFF` | `#17171F` | `n-0` / `surface` |
| `--foreground` | `#14141B` | `#EDEDF2` | `ink` / `text` |
| `--muted` | `#ECEBE6` | `#1F1F29` | `n-100` / `surface-raised` |
| `--muted-foreground` | **`#6B6A64`** | `#9A9AA8` | новый текстовый оттенок / `text-muted` |
| `--border` | `#DEDCD5` | `#2A2A36` | `n-200` / `border` |
| `--border-strong`, `--input` | **`#8C8A82`** | **`#6B6B7B`** | граница элементов управления и полей ввода, 3:1 на `card` и `background` |
| `--primary` | `#4F3FE6` | `#7C70FF` | `takt-indigo` |
| `--primary-foreground` | `#FFFFFF` | **`#0F0F14`** | белый на тёмном primary даёт 3.7:1 |
| `--ring` | `#4F3FE6` | `#7C70FF` | фокус |
| `--destructive` | **`#CE2C31`** | **`#FF6369`** | `#E5484D` как текст даёт 3.9:1 |
| `--destructive-foreground` | `#FFFFFF` | **`#0F0F14`** | белый на тёмном destructive даёт 2.9:1 |
| `--destructive-soft` | **`#FDF0F0`** | **`#3A1F27`** | непрозрачная подложка под красный текст: 4.69:1 и 5.15:1 |
| `--pulse` | `#22C79A` | `#2EE0AE` | только заливки и графика |
| `--success` / `--success-text` | `#22C79A` / **`#167A52`** | `#2EE0AE` / `#2EE0AE` | `#1FA971` как текст даёт 3.0:1 |
| `--warning` / `--warning-text` / `--warning-soft` | `#F5A524` / **`#8A5A00`** / `#FEF3DC` | `#F5A524` / `#F5C46B` / `#2A2214` | баннер подтверждения |
| `--warning-foreground` | `#14141B` | `#14141B` | текст на заливке `warning`, контраст 8.98 |
| `--avatar-1…8` | `#4F3FE6 #7C3AED #0F766E #0369A1 #BE123C #B45309 #15803D #4A4A52` | те же | фон инициалов под белый текст |

Жирным отмечены значения, которых нет в PRD. Это **текстовые оттенки**: затемнённые варианты токенов PRD, которые нужны там, где цвет служит цветом текста или границы. Исходные токены PRD остаются заливками и графикой. Оттенки перечислены в разделе 15.2 PRD.

Компоненты не пишут цвета литералами. Они используют утилиты Tailwind, которые ссылаются на переменные темы.

### Контраст проверяет тест

Тест `src/app/theme-contrast.test.ts` импортирует `styles.css?raw`, разбирает блоки `:root` и `.dark` и считает контраст WCAG 2.1 для светлой и тёмной тем. Порог для текста составляет 4.5:1, для UI-элементов 3:1. Сообщение об ошибке называет тему, пару и полученный контраст. Проверяются пары:

- `foreground/background`, `foreground/card`;
- `muted-foreground/background`, `muted-foreground/card`, `muted-foreground/muted`;
- `primary-foreground/primary`, `primary/card` (ссылки);
- `destructive/card`, `destructive-foreground/destructive`, `destructive/destructive-soft`;
- `success-text/card`, `warning-text/warning-soft`, `warning-foreground/warning`;
- `white/avatar-1…8`;
- UI-пары с порогом 3:1: `ring/background`, `ring/card`, `ring/muted`, `border-strong/card`, `input/card`, `input/background`.

Индикатор фокуса и красные рамки ошибки в фокусе рисуются цветом токена без прозрачности, иначе кольцо не держит 3:1.

### Шрифты, радиусы, тени

Пакеты `@fontsource-variable/inter`, `@fontsource-variable/unbounded` и `@fontsource-variable/jetbrains-mono` заменяют Geist, а кириллица входит в каждый из них. В `@theme` заданы `--font-sans`, `--font-display` и `--font-mono`. Шкала PRD 15.3 совпадает со шкалой Tailwind, а для Display 40/48 и Caption 11/16 добавлены утилиты `text-display` и `text-caption`. Цифры в интерфейсе получают `tabular-nums`.

Радиусы PRD соответствуют `rounded-sm` (6px), `rounded-lg` (10px) и `rounded-xl` (14px) при `--radius: 0.625rem`. Тени PRD записаны в `--shadow-xs` (карточки) и `--shadow-lg` (поповеры и диалоги).

### Движение только на CSS

Анимации выполняются средствами CSS, а библиотека `motion` не используется. Токены лежат в `@theme`: `--duration-micro: 140ms`, `--duration-panel: 200ms`, `--ease-soft: cubic-bezier(0.2, 0.8, 0.2, 1)`.

| Что анимируется | Приём | Длительность |
| --- | --- | --- |
| Hover, фокус, нажатие, смена цвета | `transition-colors`, `transition-[transform]` | micro, `ease-out` |
| Раскрытие формы в строке «Безопасности» | `shared/ui/expandable.tsx`: grid `grid-template-rows: 0fr → 1fr`, у свёрнутого содержимого атрибут `inert` | panel, `--ease-soft` |
| Панель несохранённых изменений | всегда в DOM, `data-state` переключает `translate-y` и `opacity`, у закрытой атрибут `inert` | panel |
| Диалоги, меню, поповеры | `data-state` Radix и классы `tw-animate-css` из shadcn | panel |
| Уведомления | анимации `sonner` | библиотека |
| Смена раздела настроек | `<NavLink viewTransition>` и `view-transition-name: settings-content` | panel |
| Смена темы | `document.startViewTransition`, crossfade корня | panel |
| Скелетон → содержимое, новый аватар | `animate-in fade-in` на элементе с новым `key` | micro |
| Появление из `display: none` | `@starting-style` и `transition-behavior: allow-discrete` | micro |
| Сердцебиение Пульса | keyframes `pulse-beat` меняют только `scale` сердца. Новый индекс создаёт элемент заново (`key`) | удар 1,2 / 0,8 / 0,48 с по зоне, 4 / 6 / 10 повторов, всего 4,8 с, `--ease-soft` |
| Бегущая линия кардиограммы | копия линии поверх основной, `mask-image` с градиентом и keyframes `mask-position` (`pulse-sweep`). В покое копия не видна | проход 2,4 / 1,6 / 0,96 с по зоне, 2 / 3 / 5 повторов, всего 4,8 с, `linear`, чтобы подсветка шла с одной скоростью |

Браузер без View Transitions меняет раздел и тему мгновенно, без ошибки. Высота анимируется приёмом с grid, а не `interpolate-size`, потому что `interpolate-size` пока работает не во всех браузерах.

При `prefers-reduced-motion: reduce` глобальное правило в `styles.css` ставит `animation-duration` и `transition-duration` в `0.01ms`, `animation-iteration-count: 1`, отключает `::view-transition-*` и `scroll-behavior: smooth`. Это закрывает и будущую анимацию Пульса.

### Тема без мигания

Inline-скрипт в `index.html` до загрузки бандла читает `localStorage['takt-theme']` и `takt-locale`, ставит класс `dark` по теме или по `prefers-color-scheme` и атрибут `lang`. У вошедшего пользователя `ThemeProvider` после загрузки профиля принимает `user.theme` и пишет его в `localStorage`.

## Рассмотренные альтернативы

### Библиотека `motion`

Даёт анимацию выхода элементов и жесты, но добавляет около 30 КБ и вторую систему движения рядом с `tw-animate-css` и Radix. Все нужные приёмы (раскрытие, панель, диалоги, смена темы) решаются CSS, а правило `prefers-reduced-motion` одним CSS-блоком. Если понадобится drag&drop с физикой, вопрос можно пересмотреть новым ADR.

### Токены PRD без изменений

Сохраняет точное соответствие PRD, но нарушает требование WCAG AA из раздела 15.2: часть пар не проходит порог. Текстовые оттенки добавляют несколько значений, но делают требование проверяемым.

### Токены в oklch

Это формат по умолчанию у shadcn. Однако значения PRD записаны в hex, а тест контраста пришлось бы дополнять конвертацией цветовых пространств, и ревью значений стало бы сложнее.

## Последствия

**Положительные:**

- Один файл задаёт всю тему, а контраст проверяется автотестом в `pnpm check`.
- Движение единообразно и отключается одним правилом для пользователей с `prefers-reduced-motion`.
- Тема не мигает при перезагрузке.

**Отрицательные и риски:**

- Токены светлой и тёмной тем расходятся с PRD в нескольких текстовых оттенках, и их нужно держать в синхроне с разделом 15.2.
- Inline-скрипт в `index.html` потребует хеша, когда появится CSP без `unsafe-inline`.
- View Transitions поддерживаются не во всех браузерах, поэтому функциональность не должна зависеть от них.

**Что нужно сделать или отслеживать:**

- Новый цвет сначала добавляется в `styles.css` и в список пар теста контраста, а потом используется в компонентах.
- Новую анимацию выбирают из таблицы выше. Если подходящего приёма нет, сначала дополняют таблицу.

## Ссылки

- [PRD, раздел 15 «Дизайн-код»](../../takt-prd.md)
- [ADR 00](00-repository-structure-and-tech-stack.md), открытый вопрос о переносе токенов
- [WCAG 2.1, критерий 1.4.3](https://www.w3.org/TR/WCAG21/#contrast-minimum)
- [MDN: View Transition API](https://developer.mozilla.org/docs/Web/API/View_Transition_API)
