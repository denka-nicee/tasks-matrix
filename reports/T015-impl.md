> Status: done

# Отчёт реализации T015 — «Сделать задачей»

Реализовано по промту T015 и спеке §7.10, FR-18. Зона владения соблюдена:
только `src/commands/make-task.ts`, `tests/integration/make-task.test.ts` плюс этот отчёт. Файлы зон T001–T014 и остальные зоны не трогал. `main.js` не коммитится.

## Что сделано

**`src/commands/make-task.ts` (новый)** — экспортирует `makeTask(app, settings, options)` (§7.10, FR-18):

- Берёт активный файл `app.workspace.getActiveFile()`; если нет файла — выходит тихо.
- Читает frontmatter через `app.metadataCache.getCache(file.path)`.
- Если `type: list` — отказ с `Notice`, запись и перенос не выполняются, тело не трогается.
- Если файл вне `tasksRoot` — переносит в `<root>/<domain>/` через `fileManager.renameFile` (иначе задача не попадёт в вид, FR-18).
- Если внутри корня — ставит `type: task` на месте; перенос в подпапку домена — опция `moveIntoDomain` (по умолчанию выключена).
- Тело заметки не меняется (запись только frontmatter через `writeNote`).
- Уже `type: task` — запись идемпотентна (`type: task` снова); домен задаётся путём файла (§7.2), в frontmatter не пишется (`writeNote` пропускает ключ `domain`).
- После записи — `invalidateFile(file.path)` + `refresh()` через колбэки (как в T011 `writeNote`, §7.9 п.6).

**`tests/integration/make-task.test.ts` (новый)** — интеграционные тесты на мок-Vault (`app.workspace.getActiveFile`, `metadataCache.getCache`, `fileManager.processFrontMatter`/`renameFile`, мок `Notice`):

- конвертация без потери тела: `type: task` на месте, без переноса, инвалидация кэша + `refresh`;
- отказ для `type: list`: `Notice`, без вызова `processFrontMatter`, без переноса, без инвалидации/refresh;
- перенос файла извне корня внутрь в папку домена (`Tasks/Work/Note.md`) + запись `type: task`;
- уже `type: task`: идемпотентная запись, без переноса, инвалидация + refresh;
- перенос в подпапку домена только когда опция `moveIntoDomain` включена.

## Изменённые / созданные файлы

- `src/commands/make-task.ts` (новый)
- `tests/integration/make-task.test.ts` (новый)
- `reports/T015-impl.md` (новый, этот отчёт)

Иные файлы не трогал. Зоны T001–T014 и остальные зоны без изменений. `main.js` пересобрался локально при проверке, но не коммитится (`.gitignore`); коммитов не делал.

## Команды и результаты

| Команда | Результат |
|---|---|
| `npm run typecheck` (`tsc --noEmit`) | **passed** — ошибок нет, выход 0 |
| `npm run test:run` (`vitest run`) | **passed** — Test Files: 22 passed; Tests: **254 passed** (в т.ч. 5 новых T015); 0 failed |
| `npm run lint` (`eslint .`) | **passed** — 0 ошибок; предупреждения только существующие в `src/ui/*`, `src/view/*` (были до T015), мой код чист, выход 0 |
| `npm run build` (`tsc -noEmit -skipLibCheck && esbuild production`) | **passed** — выход 0 |

## Отклонения от задачи

- Сообщение `Notice` при отказе для `type: list` жёстко задано на английском (§7.11 требует все UI-строки через `t(key)`). Ключ i18н (`notice.make-task.list` + пары en/ru) не добавил, потому что файлы `src/i18n/en.ts`/`src/i18n/ru.ts` находятся вне зоны владения T015. Правильное место для строки — словарь i18n (задача i18n/T002 или отдельный follow-up).

## Блокеры

Нет.

> Status: done
