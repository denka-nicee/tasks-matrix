> Status: done

# Отчёт реализации T004 — Даты и квадрант

## Что сделано

Реализованы чистые функции работы с датами, срочностью и квадрантом в новой директории `src/core` (без импорта `obsidian`), плюс автотесты.

**`src/core/dates.ts`**
- `parseDate(value)` — ISO `YYYY-MM-DD` и `DD.MM.YYYY` → локальный `Date`; невалидные строки и несуществующие календарные даты (30.02, месяц 13) → `undefined`. Проверка round-trip, чтобы `Date` не «катал» неверные компоненты.
- `formatDate(date, locale)` — `ru` → `DD.MM.YYYY`, `en` → `YYYY-MM-DD`; невалидное/отсутствующее → пустая строка, строка — как есть, без падения.
- `today(now?)` — локальная полночь; `now` по умолчанию `new Date()`.
- `isoToday(today)` — `YYYY-MM-DD`.
- `daysUntil(due, today)` — дни до срока: положительные = будущее, 0 = сегодня, отрицательные = просрочка; невалидное → `NaN`.

**`src/core/quadrant.ts`** (импортирует тип `Quadrant` из `src/model/types.js` — type-only, стирается при компиляции, `obsidian` не тянется)
- `urgencyScore(due, today, horizonDays)` — нет срока → 0; просрочка → 20; `0 ≤ d ≤ H` → `20*(H-d)/H` с округлением до 0.1; `d > H` → 0; `H ≤ 0` защищает от деления на ноль.
- `isUrgent(due, today, urgentWithinDays)` — срок задан и `due - today ≤ urgentWithinDays`; просрочка считается срочной.
- `autoQuadrant(priority, importantPriorities, due, today, urgentWithinDays)` — Q1 важно+срочно, Q2 важно+несрочно, Q3 неважно+срочно, Q4 неважно+несрочно.
- `resolveQuadrant(auto, manual)` — валидный `q1..q4` приоритетнее авто; иначе авто; возвращает `{ quadrant, source }` (`manual` / `auto`). Невалидный manual (`q5`, `""`, `null`, `undefined`) → авто.

**Тесты**
- `tests/unit/dates.test.ts` — оба формата, границы дня, локали, невалидный ввод.
- `tests/unit/quadrant.test.ts` — нет/просрочен/сегодня/≤N/горизонт; важно/неважно; manual/invalid.

## Изменённые / созданные файлы

- `src/core/dates.ts` (новый)
- `src/core/quadrant.ts` (новый)
- `tests/unit/dates.test.ts` (новый)
- `tests/unit/quadrant.test.ts` (новый)

Иные файлы не трогал. `main.js` не коммитит (и не трогал). Вне зоны владения T004 изменений нет.

## Команды и результаты

| Команда | Результат |
|---|---|
| `npm run typecheck` (`tsc --noEmit`) | **passed** — ошибок нет, выход 0 |
| `npm run test:run` (`vitest run`) | **passed** — Test Files: 5 passed (5); Tests: **58 passed (58)**; 0 failed |
| `npm run lint` (`eslint .`) | **passed** — предупреждений/ошибок нет, выход 0 |
| `npm run build` (`tsc -noEmit -skipLibCheck && esbuild production`) | **passed** — выход 0 |

## Отклонения от задачи

Нет существенных отклонений.
- `parseDate` возвращает `Date` (а не `{y,m,d}`), как указано в промте (`→ дата`); формат `{y,m,d}` из файла задачи — альтернативный вариант, `Date` удобнее для вызывающих.
- `formatDate` невалидное → пустая строка (строки — как есть); `daysUntil` невалидное → `NaN`. Это трактовка «невалидное — как есть / не ломаетビュー» (NFR-5): никаких исключений.

## Блокеры

Нет.

> Status: done
