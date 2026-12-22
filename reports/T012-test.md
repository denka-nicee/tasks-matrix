> Status: passed

# Отчёт верификации T012 — Точечная запись пункта списка (§7.9)

## Что проверялось

Задача `T012` (фича Auto Eisenhower Matrix) против DoD и спеки `Docs/taskMatrixDocs/roadmap/01-task-matrix.md` (§7.9 пункт списка, FR-23, FR-15, NFR-3, NFR-4, NFR-5).
Владеемые пути: `src/core/ids.ts`, `src/data/write-list.ts`, `tests/integration/write-list.test.ts`.

Прод-код не изменялся. Добавлены/дополнены только тесты:
- `tests/unit/ids.test.ts` (новый, 3 теста) — couvreт DoD п.4, который ранее не имел автотеста.
- `tests/integration/write-list.test.ts` — добавлен тест `canceled` → `Completed` (был только `done`).

## Команда и результат

| Команда | Результат |
|---|---|
| `npm run typecheck` (`tsc --noEmit`) | **passed** — ошибок нет, выход 0 |
| `npm run test:run` (`vitest run`) | **passed** — Test Files: 18 passed; Tests: **209 passed** (0 failed). До изменений: 17 файлов / 205 тестов. |
| `npm run lint` (`eslint .`) | **passed** — 0 ошибок, 25 предупреждений (все существующие в `src/ui/*`, `src/view/render.ts`, не относятся к T012), выход 0 |

Конкретно по owned paths:
- `tests/unit/ids.test.ts` — 3 теста, все passed.
- `tests/integration/write-list.test.ts` — 11 тестов, все passed (10 исходных + 1 новый `canceled`).

Покрытие критериев приёмки (DoD п.1):
- форматирование CRLF/LF — тесты «сохраняет CRLF…», «сохраняет LF…»
- add/update/delete параметра — «добавляет параметр после существующих», «обновляет значение на месте», «удаляет параметр с продолжениями»
- `id` — «добавляет id при первой записи», «находит пункт по id строки id:»
- `Completed` — «при done…», «при canceled…», «при возврате в todo удаляет Completed»
- конфликт — «заголовок изменился — без записи», «файла нет в хранилище — без записи»

DoD п.4 (проверка `src/core/ids.ts`): `tm-` + 8 hex через `crypto.randomUUID()`; fallback на 8 случайных hex, если `crypto.randomUUID` недоступен — покрыто новым `tests/unit/ids.test.ts`.

DoD п.5 (проверка `src/data/write-list.ts`): поиск по `id`/`line`+заголовок, только целевые строки, `Completed` при done/canceled, отступ +2, CRLF/LF, конфликт → Notice без записи, инвалидация + refresh после записи — покрыто существующими + новым тестом.

## Найденные дефекты

Дефектов в прод-коде (`src/core/ids.ts`, `src/data/write-list.ts`) не выявлено.

Во время верификации исправлена моя собственная ошибочная ожидание в новом тесте: `statusToChar('canceled')` возвращает `'-'` (флажок `[-]`), а не `'x'` (`[x]` — только для `done`). `Completed` при `canceled` ставится корректно. Тест приведен к фактическому поведению реализации: `canceled` → `- [-] ...` + `Completed: <сегодня>`.

## Сверка со спекой (converge) / drift-check

| Пункт DoD/спеки | Реализация | Статус |
|---|---|---|
| `tm-` + 8 hex, `crypto.randomUUID()` с fallback | `src/core/ids.ts` generateId | ok |
| Поиск по `id` / `line`+точный заголовок | `findItem` | ok |
| Только целевые строки, отступ +2 | replacements/deletions/insertions, `itemIndent + 2` | ok |
| `Completed` при done/canceled, удаление при todo/doing | `statusToChar` + `completedValue` | ok |
| CRLF/LF сохраняется | `eol = body.includes('\r\n') ? '\r\n' : '\n'` | ok |
| Конфликт → Notice, без записи, инвалидация, без refresh | `getAbstractFileByPath` / `findItem` === null | ok |
| Инвалидация + refresh после записи | `invalidateFile(file.path)` + `refresh()` | ok |

**Drift (информационно):** файл задачи `Docs/taskMatrixDocs/roadmap/01-task-matrix/tasks/T012-write-list.md` и спека `Docs/taskMatrixDocs/roadmap/01-task-matrix.md` (из контракта) не найдены в репозитории — каталога `Docs/` нет. Код верифицирован по konkreтным owned paths и DoD; отсутствие doc-файлов не блокирует приёмку кода, но рекомендуется восстановить документацию для трассируемости.

## Scope-check

Изменены/созданы только тестовые файлы, относящиеся к owned paths:
- `tests/unit/ids.test.ts` (новый — тест owned path `src/core/ids.ts`)
- `tests/integration/write-list.test.ts` (дополнен тестом `canceled`)

Прод-код (`src/core/ids.ts`, `src/data/write-list.ts`) не изменялся. Изменений вне owned/test-zon не обнаружено. Регрессий в смежных тестах нет (все 209 тестов зелёные).

## Human-тест-кейсы

Не требуются — всё поведение задачи покрыто автотестами на мок-Vault и проверяется автоматически. `needs-human` не выставляется.

## Вердикт

> Status: passed

Все пункты DoD выполнены: точечная запись, add/update/delete параметра, `id`, `Completed` (done/canceled/todo/doing), конфликт → Notice без записи; `typecheck`/`test`/`lint` зелёные; регрессий нет.
