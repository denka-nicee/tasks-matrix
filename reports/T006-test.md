> Status: passed

# Отчёт тестирования T006 — Парсер заметки-задачи

## Вердикт

`passed` — все пункты Definition of Done выполнены, автотесты зелёные, регрессий нет.

## Что проверялось

| DoD # | Критерий | Результат |
|---|---|---|
| 1 | Тесты: frontmatter, ссылка/alias, описание, прогресс, `type: list` → undefined, битые значения | passed — 25 тестов в `tests/unit/parse-note.test.ts` pokrывают все критерии (добавлен 1 краевой случай: нестроковое `frontmatter.link`) |
| 2 | Нет импорта `obsidian`; `typecheck`/`test` зелёные | passed — импортов `obsidian`/Node нет; `tsc --noEmit` и `vitest run` без ошибок |
| 3 | Отчёт `reports/T006-test.md` со статусом `passed` | passed — этот файл |

## Выполненные команды и вывод

Рабочая директория: `D:\Desktop\Projects\tasks-matrix\tasks-matrix`

1. `npm run typecheck` (`tsc --noEmit`) — выход 0, ошибок нет.
2. `npm run test:run` (`vitest run`) — Test Files: 7 passed (7); Tests: **108 passed (108)**; 0 failed; duración 2.32 s.
   - Новый тест (краевой случай): `не строковое frontmatter.link игнорируется, фолбэк на имя файла`.
3. `npm run lint` (`eslint .`) — выход 0, предупреждений/ошибок нет.
4. Проверка импорта `obsidian` в `src/core/parse-note.ts` — отсутствует. Импортируется только `type { Quadrant, Status, Task } from '../model/types.js'` (подтверждено grep'ом; совпадений только по имени параметра `path`).
5. Scope-check — изменены только файлы из зоны владения T006 (`src/core/parse-note.ts`, `tests/unit/parse-note.test.ts`) плюс этот отчёт. Подтверждено по timestamps: `parse-note.ts` 2:22:29, `parse-note.test.ts` 2:22:17, остальные файлы `src/core`/`tests/unit` старше (2:08–2:19). Git в окружении недоступен (не репозиторий).

## Converge / drift-check со спекой

Сверка с `Docs/taskMatrixDocs/roadmap/01-task-matrix.md` (§7.1, §6.4, FR-2) и файлом задачи `Docs/taskMatrixDocs/roadmap/01-task-matrix/tasks/T006-parse-note.md`:

- `frontmatter.type === 'list'` → `undefined` ✓ (§7.1 п.4)
- `title` = basename без `.md`; `displayTitle` = `frontmatter.link`, иначе алиас/цель первой `[[target|alias]]` в теле, иначе `title` ✓ (§7.1 п.7, задача T006)
- Поля из frontmatter: `subdomain`, `priority`, `due`, `effort`, `energy`, `status`, `completed`, `quadrant`, `boost`, `link` → `linkTarget`/`linkPath` через `resolveLink` ✓ (§6.4)
- `description` = всё тело, если передано ✓ (FR-2)
- Прогресс по чекбоксам тела: `total` — все, `done` — `[xX]`, `[-]` в `total` ✓ (§7.1 п.9)
- Сырая задача: `id: note:<path>`, `source: 'note'`, `order: 0`, `domain: 'inbox'`, `listWeight: 0` ✓ (§6.1, задача T006)
- Битые значения: неизвестный `status` → `todo`; невалидный `quadrant` (`q9`, `Q2`) игнорируется, дефолт `q4`/`auto`; нечисловой `boost` игнорируется; нестроковые поля пропускаются; неизвестные ключи игнорируются; без исключений ✓ (§7.4, §8.3 NFR-5, задача T006)
- `manualQuadrant`/`quadrantSource` заполняются; авто-квадрант по настройкам выполняется позже (вне зоны T006) ✓ (задача T006, раздел «Зависимости»)

Расхождений со specs не найдено. Drift — нет.

## Scope-check

Изменения ограничены зоной владения T006:
- `src/core/parse-note.ts` (новый, реализация)
- `tests/unit/parse-note.test.ts` (новый/дополнен, 25 тестов)
- `reports/T006-test.md` (этот отчёт тестировщика)

Вне зоны владения изменений нет. `main.js` не трогал. Прод-код не правил (только тесты и отчёт).

## Дефекты

Нет.

## Human-тест-кейсы

Не требуются — тип тестирования по задаче: Авто. Все критерии приёмки покрыты автотестами.
