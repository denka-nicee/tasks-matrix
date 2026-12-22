> Status: passed

# Отчёт верификации T011 — Запись заметки

## Что проверялось

Задача `T011` (фича Auto Eisenhower Matrix) против DoD и спеки `Docs/taskMatrixDocs/roadmap/01-task-matrix.md` (§7.9, FR-15, FR-17, NFR-3, NFR-4).
Владеемые пути: `src/data/write-note.ts`, `tests/integration/write-frontmatter.test.ts`.

## Команда и результат

| Команда | Результат |
|---|---|
| `npm run typecheck` (`tsc --noEmit`) | **passed** — ошибок нет, выход 0 |
| `npm run test:run` (`vitest run`) | **passed** — Test Files: 16 passed; Tests: **196 passed** (0 failed) |
| `npm run lint` (`eslint .`) | **passed** — 0 ошибок, 25 предупреждений (существующие в `src/ui/*`, `src/view/render.ts`, до T011), выход 0 |

Конкретно файл T011: `tests/integration/write-frontmatter.test.ts` — 7 тестов, все passed:
- меняет только переданные ключи, остальные не трогает;
- пустое/undefined значение удаляет ключ;
- `type: task` записывается; `domain` не попадает в frontmatter;
- `status` → done/canceled ставит сегодняшнюю ISO в `completed`; `todo`/`doing` удаляет `completed` (существующая дата не перезаписывается без явного `completed`, явно передана — записывается);
- после записи инвалидация кэша файла + `refresh`;
- конфликт: файла нет — ничего не писать, `Notice`, инвалидация кэша, без `refresh`;
- `Notice` с локализованным сообщением (i18n не ломается).

## Сверка со спекой (converge)

| Пункт спеки §7.9 / FR / NFR | Реализация в `src/data/write-note.ts` | Статус |
|---|---|---|
| Меняются только затронутые ключи; очистка — удаление ключа | `applyTaskChanges` трогает только ключи из `changes`; `undefined`/`''` → `delete` | ok |
| `type: task` — обычный ключ frontmatter | записывается как остальные поля | ok |
| `domain` не поле frontmatter заметки (домен — по пути файла §7.2) | `domain` явно пропускается в `applyTaskChanges` | ok (см. примечание ниже) |
| `status` → done/canceled: пустой `completed` = сегодняшняя ISO | `isoToday(today())`, существующая не перезаписывается, явно передана — записывается | ok |
| `status` → todo/doing: удалить `completed` | `delete frontmatter.completed` | ok |
| Конфликт: файла нет → ничего не писать, `Notice`, инвалидация кэша | `getAbstractFileByPath` проверка; `Notice`, `invalidateFile`, без `processFrontMatter`/`refresh` | ok |
| После записи — инвалидация кэша файла + обновить вид | `invalidateFile(file.path)` + `refresh()` | ok |

## Scope-check

Изменены/созданы только owned paths задачи: `src/data/write-note.ts` и `tests/integration/write-frontmatter.test.ts` (отчёт исполнителя `reports/T011-impl.md` — его артефакт). Регрессий в смежных тестах нет (все 196 тестов зелёные). Лишних изменений вне зоны владения не обнаружено.

## Уточнения (не дефекты)

- `domain` не пишется в frontmatter — это соответствует спеке §7.2 (домен определяется путём файла), а не отклонение.
- Опциональные колбэки `WriteNoteOptions` (`invalidateFile`, `refresh` с ноу-опсами) —extension за минимальный контракт `writeNote(app, file, changes)`, обоснован исполнителем: в продакшене инвалидация/перерисовка происходят через событие `vault 'change'` → `main/index.ts` (FR-22); колбэки нужны для целевой инвалидации одного файла и для тестирования.

## Human-тест-кейсы

Не требуются — всё поведение задачи покрыто автотестами на мок-Vault и проверяется автоматически. `needs-human` не выставляется.

## Вердикт

> Status: passed

Все пункты DoD выполнены: точечная запись, удаление ключей, `type: task`, дата завершения (done/canceled/todo/doing), конфликт → Notice без записи; `typecheck`/`test`/`lint` зелёные; регрессий нет.
