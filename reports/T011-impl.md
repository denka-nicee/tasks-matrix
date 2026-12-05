> Status: done

# Отчёт реализации T011 — Запись заметки

Реализовано по промту T011 и спеке §7.9, FR-15, FR-17, NFR-3, NFR-4.

## Что сделано

**`src/data/write-note.ts` (новый)** — функция `writeNote(app, file, changes, options?)`:

- Конфликт: `app.vault.getAbstractFileByPath(file.path)` отсутствует → `Notice(t('notice.conflict', { name }))`, ничего не писать, `invalidateFile(path)` (§7.9, NFR-3).
- `app.fileManager.processFrontMatter(file, callback)` — точечная запись: меняются только ключи из `changes`; `undefined`/пустое значение → удаление ключа (§7.9, NFR-4).
- `status → done/canceled`: пустой `completed` = сегодняшняя ISO (`isoToday(today())`); явно переданная дата записывается, существующая не перезаписывается. `status → todo/doing`: `completed` удаляется (§7.9, FR-15).
- `type: task` — как обычный ключ frontmatter. `domain` принимается в контракте создания/конвертации, но не пишется в frontmatter: домен заметки определяется путём файла (§7.2), размещение/перемещение файла — за вызывающим (§7.10).
- После записи — `invalidateFile(file.path)` + `refresh()` (§7.9 п.6). В реальном Obsidian запись через `fileManager` порождает событие `vault 'change'`, которое инвалидирует кэш и перерисовывает виды (`main/index.ts`, FR-22); колбэки позволяют сделать то же целевым образом без ожидания события.

**`tests/integration/write-frontmatter.test.ts` (новый)** — интеграционный тест на мок-Vault: точечная запись, удаление ключей, `type: task`, дата завершения (done/canceled/todo/doing, явно передана/сохранена/не перезаписана), конфликт (нет вызова processFrontMatter, Notice, инвалидация кэша, без refresh).

## Изменённые / созданные файлы

- `src/data/write-note.ts` (новый)
- `tests/integration/write-frontmatter.test.ts` (новый)
- `reports/T011-impl.md` (новый, этот отчёт)

Иные файлы не трогал. Зоны T001–T010 и остальные зоны без изменений. `main.js` пересобрался локально при проверке, но не коммитится (`.gitignore`); коммитов не делал.

## Команды и результаты

| Команда | Результат |
|---|---|
| `npm run typecheck` (`tsc --noEmit`) | **passed** — ошибок нет, выход 0 |
| `npm run test:run` (`vitest run`) | **passed** — Test Files: 16 passed; Tests: **196 passed** (193 существующих + 7 новых T011); 0 failed |
| `npm run lint` (`eslint .`) | **passed** — 0 ошибок, 25 предупреждений (существующие в `src/ui/*`, `src/view/render.ts`, были до T011), выход 0 |
| `npm run build` (`tsc -noEmit -skipLibCheck && esbuild production`) | **passed** — выход 0 |

## Отклонения от задачи

- Добавлен опциональный 4-й аргумент `WriteNoteOptions` (`invalidateFile?: (path) => void`, `refresh?: () => void`) с ноу-опсами по умолчанию: сигнатура `writeNote(app, file, changes)` по контракту сохраняется, но без колбэков инвалидация/refresh в этом слое невозможны (доступ к `TaskStore` вида есть только у вызывающего). В продакшене то же самое происходит автоматически через событие `vault 'change'` → `main/index.ts` (§7.12, FR-22); колбэки нужны для целевой инвалидации одного файла и для тестирования.

## Блокеры

Нет.

> Status: done
