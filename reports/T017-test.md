> Status: passed

# Отчёт верификации T017 (попытка 2) — Правка, справочник, шаблон свойств

Репозиторий: `D:\Desktop\Projects\tasks-matrix\tasks-matrix`, ветка `feature/01-task-matrix`.
Зона владения T017: `src/ui/edit-form.ts`, `src/commands/open-field-reference.ts`, `src/commands/insert-properties.ts`, `tests/integration/edit.test.ts`.
Спека: `Docs/taskMatrixDocs/roadmap/01-task-matrix.md` (FR-17, FR-19, FR-20, §7.10, §7.9).
Контекст: повторная проверка после `failed` (D1 — rename заметки без смены названия).

## Команды (полный прогон)

| Команда | Результат |
|---|---|
| `npm run typecheck` (`tsc --noEmit`) | exit 0, ошибок нет |
| `npm run test:run` (`vitest run`) | exit 0, **Test Files 24 passed (24), Tests 284 passed (284)** (6.72s) |
| `npm run lint` (`eslint .`) | exit 0, **0 errors, 61 warnings** (стилевые `obsidianmd/prefer-create-el`/`no-tfile-tfolder-cast`/`no-alert` в существующих UI-файлах; в `edit-form.ts` — 5 тех же `prefer-create-el`, паттерн как в `task-form.ts`; не блокируют) |

## Проверка DoD / критериев приёмки

1. **Правка не меняет формат (FR-17, §7.10).** `edit-form.ts`: поле формата — только `span` (read-only), `type`/`format` не попадают в запись. `applyNoteEdit` пишет только целевые поля через `writeNote` (T011), `changesForNote` содержит только переданные ключи; `type` не трогается. Тест `edit.test.ts` «пишет только целевые поля, сохраняет type и не добавляет format» — passed (проверяет `type === 'task'`, `format` отсутствует, неизменённые поля сохранены).
2. **Переименование файла заметки (FR-17, §7.10).** Заметка: поле «Название» инициализируется `fileStem(task.filePath)` (basename без `.md`), а не `displayTitle` (`renderEditForm`, строка с `initialTitle = isNote ? fileStem(task.filePath) : task.displayTitle`). Для списка остаётся `task.displayTitle` (текст пункта). `applyNoteEdit` переименовывает только при реальном изменении: сравнение `sanitizeFilename(title) !== fileNameOf(file)`; путь в той же папке (`renamedPath`), санитизация `[\\:*?"<>|/]`, конфликт имени — суффикс ` (2)` (`uniquePath`). Вызов `fileManager.renameFile`. Тесты: «смена названия заметки переименовывает файл в той же папке», «имя переименовываемого файла санитизируется» — passed.
3. **Регрессия D1 (блокер прошлой попытки) — исправлена.** Тест «заметка с link: сохранение без правок не переименовывает файл»: задача с `displayTitle: 'Some Page'`/`linkTarget: 'Some Page'`, поле ввода = `My Task` (имя файла), submit без правок → `renameFile` НЕ вызван, `processFrontMatter` вызван 1 раз. Тест «реальное изменение названия переименовывает файл»: изменение на `Renamed` → `renameFile` вызван с `Tasks/Work/Renamed.md`. Оба passed.
4. **Справочник перезаписывается (FR-19, §7.10).** `open-field-reference.ts`: создаёт/перезаписывает `<root>/_Auto Eisenhower Matrix Fields.md` (root нормализуется; пустой root → в корне). Существующий файл — `vault.modify` (перезапись целиком), отсутствующий — `vault.create`. Таблица: ключ, подпись EN, подпись RU, допустимые значения, псевдонимы; значения приоритета/трудозатрат/энергии из настроек. Тесты: создание, перезапись с новыми настройками — passed.
5. **Локализация «Allowed values» (FR-19, §7.11).** Значения вынесены в `Record<Locale, string>` (`same()` для языконейтральных, отдельные en/ru для number/text/reserved). EN-тест подтверждает `number/text/reserved` и отсутствие русских слов (`число/текст/зарезервировано`). RU-тест (`setLocale('ru')`) подтверждает русский заголовок и русские значения `число/текст/зарезервировано`. Passed.
6. **Шаблон свойств добавляет только отсутствующие (FR-20, §7.10).** `insert-properties.ts`: шаблон заметки `type, subdomain, priority, due, effort, energy, status, completed, quadrant, boost, link`; списка `type, weight, subdomain`. Вставляет только отсутствующие пустые `key:`; существующие ключи/значения/порядок не трогает; при полном наборе — без записи; нет frontmatter — создаёт блок; незакрытый frontmatter — не повреждает; нет файла — `Notice` без записи. Тесты: добавление только недостающих, шаблон списка, «все ключи есть — не меняется», конфликт/нет файла — passed.
7. **Список: правка текста пункта с проверкой конфликта (FR-17, §7.9).** `applyListEdit`: поиск пункта по `itemId`/`line`, проверка `displayTitle` совпадает с задачей — иначе конфликт (`Notice`, invalidate, без записи). Текст меняется с сохранением чекбокса и `[[target|alias]]` (меняется только псевдоним); параметры через `writeListItem` (T012), не дублируя логику. Тесты: изменение текста+параметров с сохранением id/остальных строк, сохранение wiki-ссылки с заменой псевдонима, конфликт при изменённом заголовке — passed.

## Converge / drift-check

- **Converge (со спекой §7.10/FR-17/19/20):** D1 устранён — название заметки = имя файла, rename только при реальном изменении. Формат не меняется, запись через `writeNote`/`writeListItem`, справочник перезаписывается и локализован, шаблон добавляет только отсутствующие. Расхождений не найдено.
- **Drift-check:** реализация совпадает с задачей T017 и отчётом исполнителя; доки-артефакты `Docs/` не требуют обновления в рамках верификации.

## Scope-check

- Проверены только файлы зоны T017: `src/ui/edit-form.ts`, `src/commands/open-field-reference.ts`, `src/commands/insert-properties.ts`, `tests/integration/edit.test.ts`.
- **Вне зоны (не дефект T017):** команды `open-field-reference`/`insert-properties` не зарегистрированы в `src/main/index.ts` — регистрация вне owned-путей T017 (осознанно, требуется отдельная привязка). На DoD T017 не влияет.
- Прод-код тестировщиком не менялся; временных файлов не оставлено.

## Дефекты

Блокирующих/новых дефектов не найдено. D1 закрыт кодом и регрессионными тестами.

## Вердикт

**passed** — DoD выполнен: правка не меняет формат; переименование заметки только при реальном изменении имени (D1 исправлен, есть регрессия); справочник создаётся/перезаписывается с локализованными значениями; шаблон добавляет только отсутствующие ключи; `typecheck`/`test`/`lint` зелёные (lint — 0 errors).