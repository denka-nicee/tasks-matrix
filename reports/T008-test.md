> Status: passed

# Отчёт тестирования T008 — Домены, наследование, скоринг, сортировка, сборка (store)

## Проверено по DoD

| # | Критерий приёмки | Результат |
|---|------------------|-----------|
| 1 | Тесты доменов/наследования/скоринга/сортировки; интеграционный store | passed — 5 тестовых файла T008 (domain, inheritance, scoring, sort unit + store integration) |
| 2 | `src/core` без `obsidian`; `typecheck`/`test` зелёные | passed —см. ниже |
| 3 | Отчёт `reports/T008-test.md` со статусом `passed` | этот отчёт |

## Выводы команд

- `npm run typecheck` (`tsc --noEmit`) — **passed**, выход 0, ошибок нет.
- `npm run test:run` (`vitest run`) — **passed**: Test Files 13 passed (13), Tests **164 passed (164)**, 0 failed, 3.35с.
- `npm run lint` (`eslint .`) — **passed**, предупреждений/ошибок нет, выход 0.

## src/core без `obsidian`

Греп `from "obsidian"` / `require("obsidian")` по `src/core/*.ts` — совпадений нет. Упоминания только в комментариях ("не импортируют obsidian"). `obsidian` импортируется только в `src/data/task-store.ts` (слой `src/data` имеет право), а в тестах используется мок `tests/mocks/obsidian.ts` через алиас в `vitest.config.ts`.

## buildTasks (src/data/task-store.ts) — проверка кэша/инвалидации/дебауса/onUpdate

Подтверждено кодом и интеграционным тестом `tests/integration/store.test.ts`:
- `buildTasks(app, settings)` сканирует → обогащает доменами/поддоменами → наследование → квадрант → скоринг → сортировку; `_domain.md` не становится задачей; результат: активные (score↓, due↑, order↑, title), затем завершённые (completed↓, title).
- Кэш `path → {mtime, size, tasks}`: файлы с совпадающим `stat` не разбираются повторно; повторный вызов использует кэш (`cache.size === 3` в тесте).
- `invalidateFile(path)` удаляет запись файла; `invalidateAll()` очищает весь кэш.
- `observe(app)` вешает `change`/`delete`/`rename` на vault и `change` на metadataCache с дебаунсом 250 мс; подписчики уведомляются один раз за окно дебаунса; `onUpdate(listener)` возвращает отписку.
- Проверки: изменение `mtime`/`size` инвалидирует запись; дебаунс 249 мс — вызова нет, +1 мс — один вызов; несколько событий в окне — один вызов; отписка прекращает уведомления.

## Converge / drift-check (сверка со спекой)

Спека §7.2 (домены/поддомены, FR-4/FR-5), §7.3 (наследование, FR-6), §7.5 (скоринг, FR-8), §7.7 (сортировка, FR-9) — реализация соответствует:
- вес неизвестного поддомена 0; отсутствующий `effort` → нижняя граница 0.083 ч; отсутствующая `energy` → 0.5 (нейтральный множитель);
- `score = (baseValue + boost) / effortFactor * energyFactor`, детерминировано;
- активные: score убыв., due возр. (без срока — в конец), order возр., title localeCompare; завершённые: completed убыв. (свежие сверху, без даты — в конец), затем title;
- `score` не хранится в `Task` (§6.1) — подаётся через колбэк `scoreOf`.

Никаких расхождений (drift) не найдено.

## Scope-check (зона изменений)

Функциональный код изменён только в зоне владения T008:
- `src/core/domain.ts`, `src/core/inheritance.ts`, `src/core/scoring.ts`, `src/core/sort.ts`, `src/data/task-store.ts`
- `tests/unit/domain.test.ts`, `tests/unit/inheritance.test.ts`, `tests/unit/scoring.test.ts`, `tests/unit/sort.test.ts`, `tests/integration/store.test.ts`

Вне зоны.owner изменены только конфигурационные/инструментальные файлы (не функциональность T008): `eslint.config.mts` (игнор `tests`), `package.json` (скрипты `test`/`test:run`/`typecheck`, devDeps vitest/eslint/jsdom/vite), `tsconfig.json` (`include` для тестов), `package-lock.json` (отражает зависимости). Требуются для запуска `typecheck`/`test`/`lint`, функционала фичи не касаются.

## Дефекты

Нет.

## Human-тест-кейсы

Не требуются — все критерии приёмки и крайние случаи (пустой frontmatter, неизвестный поддомен, нечисловой вес/boost, невалидный статус, отсутствующий effort/energy, буст, детерминизм, кэш mtime/size, дебаунс 250 мс, отписка) покрыты автотестами. `needs-human`: нет.

## Вердикт

`passed` — все пункты DoD выполнены.
