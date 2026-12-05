> Status: done

# Отчёт реализации T007 — Обход хранилища

Реализовано по промту T007 и спеке §7.1 (п. 1–5), FR-1…FR-3, §7.2.

## Что сделано

**`src/data/scan.ts` (новый)** — функция `scanVault(app, tasksRoot): Promise<ScanResult>`:

- `tasksRoot` нормализуется (отрезаются ведущий и замыкающий `/`).
- Пустой корень или корень, который не является папкой (`getAbstractFileByPath` не `TFolder`) → `{files: [], hasRoot: false}`.
- Рекурсивный обход только внутри корня (`walkFolder` от корня); файлы вне корня не читаются (FR-1).
- Папки и файлы с префиксом `_` пропускаются, кроме `_domain.md` (§7.1 п.2).
- frontmatter берётся из `metadataCache.getCache(path)`; тело читается только у `type: list` (§7.1 п.3).
- Классификация: `frontmatter.type === 'list'` → список с пунктами (`parseList`), иначе заметка (§7.1 п.4, FR-2, FR-3).
- Домен = первый сегмент пути относительно корня (`inbox` для файлов в корне), поддомен = второй сегмент (§7.2); глубже не углубляемся.
- Возвращает `{ files: RawFile[], hasRoot: boolean }`, где `RawFile` содержит `path`, `type`, `frontmatter`, `body`/`items` (только для списков), `domain`, `subdomain`.
- `src/data` импортирует `obsidian` (разрешено для этого слоя).

**`tests/integration/scan.test.ts` (новый)** — интеграционный тест на мок-Vault:

- заметки + списки + `_domain.md` в корне; `_`-файл (`_draft.md`) и `_`-папка (`_Archive/`) пропускаются;
- файл вне корня (`Other/Outside.md`) игнорируется;
- отсутствующий и пустой корень → `hasRoot: false`;
- нормализация `/Tasks/` → `Tasks`;
- тело читается только у списка, у заметок `body` отсутствует;
- пункты списка парсятся (`parseList`), статусы и `displayTitle` проверяются;
- домен `inbox` / `Work` и отсутствие поддомена проверяются.

## Изменённые / созданные файлы

- `src/data/scan.ts` (новый)
- `tests/integration/scan.test.ts` (новый)
- `vitest.config.ts` (изменён)
- `reports/T007-impl.md` (новый, этот отчёт)

Иные файлы не трогал. `main.js` не коммитил и не трогал. Вне зоны владения T007 (T001–T006) изменений нет.

## Команды и результаты

| Команда | Результат |
|---|---|
| `npm run typecheck` (`tsc --noEmit`) | **passed** — ошибок нет, выход 0 |
| `npm run test:run` (`vitest run`) | **passed** — Test Files: 8 passed (8); Tests: **112 passed (112)**; 0 failed |
| `npm run lint` (`eslint .`) | **passed** — предупреждений/ошибок нет, выход 0 |
| `npm run build` (`tsc -noEmit -skipLibCheck && esbuild production`) | **passed** — выход 0 |

## Отклонения от задачи

- `_domain.md` не пропускается при обходе (явное исключение в §7.1 п.2 «кроме `_domain.md`») и попадает в `files` как заметка (`type` по frontmatter, по умолчанию `note`). Чтение конфига домена (`label`, `icon`, `weight`, `subdomains`, `defaults`) остаётся за T008.
- `vitest.config.ts`: алиас `obsidian` заменён с относительного `./tests/mocks/obsidian.ts` на абсолютный путь через `import.meta.url`. Существующие тесты импортируют `obsidian` только через `import type` (esbuild выкидывает его до резолвинга), поэтому проблема не вскрывалась до T007 — `src/data/scan.ts` и новый тест импортируют `obsidian` как значение, и без абсолютного пути `vitest run` падал на `Failed to resolve import "obsidian"`.

## Блокеры

Нет.

> Status: done
