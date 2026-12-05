> Status: passed

# FEATURE-verify — `01-task-matrix` (повторная сквозная проверка T001–T021)

Дата: 2026-12-05. Репозиторий кода: `tasks-matrix`, ветка `feature/01-task-matrix`, коммит `c670b1c`.
Спека: `Docs/taskMatrixDocs/roadmap/01-task-matrix.md` (v2, approved).
Предыдущий отчёт: `reports/FEATURE-verify.md` (был `failed`) — перезаписан этим вердиктом.
Проверяющий не менял прод-код; изменены только `reports/FEATURE-verify.md` и `human-tests/FEATURE.md`. Диагностические тесты создавались временно и удалены.

## 1. Гейты (фактические числа)

| Гейт | Команда | Результат |
|---|---|---|
| Typecheck | `npm run typecheck` | exit 0, ошибок нет |
| Тесты | `npm run test:run` | exit 0: **31 файл, 352/352 теста passed** |
| Линт | `npm run lint` | exit 0: **0 errors, 79 warnings** (`obsidianmd/prefer-create-el`, `no-tfile-tfolder-cast`, `no-unused-vars`, `sentence-case`; ошибок нет) |
| Сборка | `npm run build` | exit 0 (`tsc -noEmit -skipLibCheck` + esbuild production), `main.js` 93 198 B |

Дополнительно: `git ls-files main.js` — пусто; `.gitignore` содержит `main.js`; `manifest.json` (`isDesktopOnly:false`, `minAppVersion:1.13.0`), `versions.json`, `package.json` согласованы; `.github/workflows/{lint,release}.yml` на месте; LICENSE MIT; README на английском.

## 2. Проверка заявленных исправлений

| # | Что проверялось | Где | Тест/факт | Итог |
|---|---|---|---|---|
| 1 | `window.prompt` → DOM-оверлей | `src/ui/prompt.ts`; `task-form.ts` (5 кнопок «+»), `settings/domain-page.ts` (домен/поддомен) | `tests/unit/prompt.test.ts` (4), `tests/integration/view-actions.test.ts` (2); `rg 'window.prompt' src` — только комментарий | **подтверждено** |
| 1a | Ошибки `onAdd` показывают `Notice` | `task-form.ts:299-304, 357-362, 428-433, 488-493, 533-538`; `domain-page.ts:330-336, 388-399` | try/catch + `new Notice(t('notice.error'))`; `create.test.ts`/`view-actions.test.ts` | **подтверждено** |
| 2 | Команды `add-task`, `open-completed` (§6.5) | `src/main/index.ts:68-80`; `open-dashboard.ts` возвращает `TaskMatrixView`; `task-matrix-view.ts:156` `setTab` | `plugin.test.ts` (регистрация); диагностический прогон: `open-completed` вызывает `setTab('completed')`, `add-task` создаёт форму — 2/2 passed (файл удалён) | **подтверждено** |
| 3 | FR-13: источник на строке | `task-matrix-view.ts:137-138, 148-149, 229-235`; `task-card.ts:80,159` | `view-actions.test.ts:408-427` проверяет `openFile(path, { eState: { line: 3 } })` | **подтверждено для иконки/вкладки** (см. D13) |
| 4 | FR-22: `observe()` из `onload`, дебаунс 250 мс, delete/rename | `main/index.ts:115-116, 191-195`; `task-store.ts:139-156`; `cache.ts:13, 55-76` | `plugin.test.ts:141-148` (delete/rename), `store.test.ts:257-287` (250 мс, отписка), `cache.test.ts:37-68` | **подтверждено** |
| 5 | Нет `innerHTML`/`outerHTML` | `rg` по `src` — только комментарии; `task-form.ts:338` `replaceChildren()` | `tests/unit/forbidden.test.ts:51-52` | **подтверждено** |
| 6 | CI запускает тесты | `.github/workflows/lint.yml:27` `npm run test:run` | diff коммита — только добавленная строка | **подтверждено** |
| 7 | §8.3: сканеры Node/Electron/сети/`eval`/слоёв | `tests/unit/forbidden.test.ts` | 3 describe: импорты, сеть/`eval`/`innerHTML`, `model`/`core` без `obsidian` | **подтверждено** |
| 8 | §7.11: `Notice` при смене языка | `settings/settings-page.ts:71-87` | `applyLocale` уведомляет только если `appliedLocale !== undefined`; `main/index.ts:48` вызывает `setLocale` напрямую, `appliedLocale` не инициализируется | **частично (D9)** |
| 9 | Мёртвый код `VIEW_MODES`/`viewModeId` удалён | `src/view/state.ts` | `rg` по `src` — совпадений нет | **подтверждено** |

## 3. Покрытие FR

| FR | Где реализовано | Тест | Статус |
|---|---|---|---|
| FR-1 Обнаружение | `src/data/scan.ts` | `integration/scan.test.ts` | покрыто |
| FR-2 Заметка-задача | `src/core/parse-note.ts`, `data/task-store.ts` | `unit/parse-note.test.ts`, `integration/scan.test.ts` | покрыто |
| FR-3 Файл-список | `src/core/parse-list.ts` | `unit/parse-list.test.ts` | покрыто |
| FR-4 Домены | `src/core/domain.ts`, `task-store:loadDomainDefs` | `unit/domain.test.ts`, `integration/store.test.ts` | покрыто |
| FR-5 Поддомены | `domain.ts:subdomainIdOfPath` | `unit/domain.test.ts` | покрыто |
| FR-6 Наследование | `src/core/inheritance.ts` | `unit/inheritance.test.ts` | покрыто |
| FR-7 Квадрант | `src/core/quadrant.ts` | `unit/quadrant.test.ts` | покрыто |
| FR-8 Скоринг | `src/core/scoring.ts` | `unit/scoring.test.ts` | покрыто |
| FR-9 Сортировка | `src/core/sort.ts` | `unit/sort.test.ts` | покрыто |
| FR-10 Ручной порядок | `core/boost.ts`, `view/reorder.ts` | `unit/boost.test.ts`, `integration/view-actions.test.ts` | покрыто |
| FR-11 Режимы | `view/state.ts`, `ui/panel.ts` | `integration/dashboard.test.ts`, `view-actions.test.ts` | покрыто |
| FR-12 Карточка | `src/ui/task-card.ts` | `integration/dashboard.test.ts`, `unit/a11y.test.ts` | покрыто |
| FR-13 Переходы | `task-card.ts`, `task-matrix-view.ts:openFile` | `view-actions.test.ts:408-427` | покрыто для иконки/вкладки; название/меню без строки — D13 |
| FR-14 Действия | `src/ui/task-menu.ts` | `integration/actions.test.ts`, `view-actions.test.ts` | покрыто |
| FR-15 Завершённые | `src/view/completed-tab.ts` | `integration/completed-tab.test.ts`, `actions.test.ts` | покрыто |
| FR-16 Создание | `src/ui/task-form.ts`, `ui/prompt.ts` | `integration/create.test.ts`, `view-actions.test.ts`, `unit/prompt.test.ts` | покрыто (форма в реальном Obsidian — ручная TC-12) |
| FR-17 Редактирование | `src/ui/edit-form.ts` | `integration/edit.test.ts` | покрыто |
| FR-18 «Сделать задачей» | `src/commands/make-task.ts` | `integration/make-task.test.ts` | частично: `domain` не пишется (D8), поведение выводит домен из пути |
| FR-19 Справочник | `src/commands/open-field-reference.ts` | `integration/edit.test.ts` | покрыто |
| FR-20 Шаблон свойств | `src/commands/insert-properties.ts` | `integration/edit.test.ts` | покрыто |
| FR-21 Локализация | `src/i18n/*`, `settings/settings-page.ts` | `unit/i18n.test.ts`, `unit/settings-tab.test.ts` | частично: Notice при первой смене (D9), жёсткая английская строка (D12), `navigator.language` вместо `getLanguage()` (D14) |
| FR-22 Обновление | `task-store.observe()` подключён | `integration/plugin.test.ts`, `store.test.ts` | покрыто |
| FR-23 Идентичность | `core/ids.ts`, `data/write-list.ts` | `unit/ids.test.ts`, `integration/write-list.test.ts` | покрыто |

## 4. Покрытие NFR

| NFR | Где реализовано | Тест | Статус |
|---|---|---|---|
| NFR-1 Мобильность | `manifest.isDesktopOnly=false`; нет Node/Electron (`forbidden.test.ts`) | `forbidden.test.ts` | покрыто, мобильная раскладка — human T019 |
| NFR-2 Производительность | `view/render.ts` (DocumentFragment), `data/cache.ts` | `integration/perf.test.ts` (2000 мс в jsdom, не 500 мс) | частично; реальный замер — human T020 |
| NFR-3 Целостность | `write-note.ts`, `write-list.ts` (конфликт → Notice) | `write-frontmatter.test.ts`, `write-list.test.ts`, `view-actions.test.ts` | покрыто |
| NFR-4 Форматирование | `write-list.ts`, `insert-properties.ts` | `write-list.test.ts` (CRLF/LF, параметры) | покрыто |
| NFR-5 Ошибки данных | `parse-*`, `task-store` try/catch | `integration/perf.test.ts`, `parse-*` | покрыто |
| NFR-6 Приватность | нет сети/`eval`/`innerHTML` | `forbidden.test.ts` | покрыто |
| NFR-7 Доступность | `ui/a11y.ts`, `styles.css` (44 px, media 719 px) | `unit/a11y.test.ts` | покрыто |
| NFR-8 Каталог | manifest/LICENSE/README/release.yml; `main.js` не в git | проверено вручную | покрыто |
| NFR-9 Тестируемость | `model`/`core` без `obsidian` | `forbidden.test.ts` | покрыто |
| NFR-10 Сборка | build/lint/test/typecheck зелёные; CI запускает `test:run` | гейты выше | покрыто |

## 5. Дефекты

### Блокирующие
Не подтверждено ни одного блокирующего дефекта из предыдущего отчёта: D1–D6 закрыты, гейты зелёные.

### D9 (не блокирующий) — §7.11: `Notice` не показывается при **первой** смене языка после загрузки
- Где: `src/settings/settings-page.ts:71-87` (`appliedLocale` начинается с `undefined`; `main/index.ts:48` вызывает `setLocale` напрямую, не `applyLocale`).
- Воспроизведение: 1) загрузить плагин; 2) Settings → Task Matrix → Locale: `ru` (первая смена в сессии); 3) Notice отсутствует; 4) переключить на `en` — Notice появляется.
- Диагностический тест (создан и удалён): `persistSettings` с первой сменой локали → `Notice` вызван 0 раз, ожидалось 1.
- Влияние: информационное уведомление; UI и `saveData` работают.

### D8 (не блокирующий, унаследован) — FR-18/§7.9: при «Сделать задачей» не пишется `domain`
- Где: `src/commands/make-task.ts:101-107` пишет только `type: task`; `src/data/write-note.ts:116-119` пропускает `domain`.
- Воспроизведение: файл вне `tasksRoot` → `make-task` → файл перенесён в `<root>/<domain>/`, `type: task` записан, ключа `domain` во frontmatter нет.
- Влияние: домен выводится из пути (§7.2), поэтому задача попадает в нужный домен; расхождение с буквальным текстом §7.9/FR-18. Отклонение задокументировано в коде, но не в спеке.

### D11 (не блокирующий) — форма не обновляет снимок `domains` после «+»
- Где: `src/ui/task-form.ts:295-308` — после `appendOption(domainSelect, value)` вызывается `refreshSubdomains()`, но массив `domains` не пополняется.
- Воспроизведение: форма → «+» у Domain → `Health` → выбрать `Health` → список поддоменов пуст; добавить поддомен, переключить домен и обратно — поддомен исчезает из селекта до переоткрытия формы.
- Влияние: косметическое; данные в `_domain.md` пишутся.

### D12 (не блокирующий) — FR-21/§7.11: жёсткая английская строка в `Notice`
- Где: `src/commands/make-task.ts:84-86` — `File "…" is a list (type: list) and cannot be converted to a task.`
- Воспроизведение: Locale `ru`, открыть файл `type: list`, выполнить `make-task` → Notice на английском.
- Влияние: одна непереведённая UI-строка; остальные строки через `t()`.

### D13 (не блокирующий) — FR-13/сценарий 4: название и меню «Источник» открывают файл без строки
- Где: `src/view/task-matrix-view.ts:137` (`onOpenLink` → `openFile(path)`), `:259` (`onOpenSource` в меню → `openFile(task.filePath)`).
- Воспроизведение: файл-список с ≥10 пунктами → клик по названию 8-го пункта без `[[ссылки]]` или меню → «Источник» → файл открывается в начале, не на строке.
- Влияние: иконка источника и вкладка «Завершённые» строку передают; название/меню — нет.

### D14 (не блокирующий) — FR-21/§7.11: язык определяется по `navigator.language`, а не по Obsidian `getLanguage()`
- Где: `src/main/index.ts:48`, `src/settings/settings-page.ts:76-80`, `src/view/task-matrix-view.ts:40-47`.
- Воспроизведение (риск): системная локаль `ru`, язык интерфейса Obsidian `en`, `locale: auto` → плагин может выбрать `ru`.
- Влияние: расхождение с §7.11 «`getLanguage()` → `ru*` = ru»; на практике зависит от Electron.

### D15 (риск, требует ручной проверки; при подтверждении — блокер) — форма ищет `window.Modal`
- Где: `src/ui/task-form.ts:716-727`, `src/ui/edit-form.ts:556-575`.
- Факт: `Modal` в Obsidian API — экспорт модуля `obsidian` (`obsidian.d.ts:6552`), в типах нет `window.Modal`; `styles.css` не содержит правил `.task-matrix-form*` / `.task-matrix-modal*`.
- Если `window.Modal` в рантайме отсутствует, форма рендерится в `document.body` без оверлея и стилей и может быть не видна. Проверить в реальном Obsidian (human TC-12). Если форма не видна — FR-16/FR-17 блокированы, нужен импорт `Modal` из `obsidian`.

## 6. Converge / drift-check / scope-check

- **Converge**: §6.5 — все шесть команд зарегистрированы (`open-dashboard`, `add-task`, `make-task`, `insert-properties`, `open-completed`, `open-field-reference`); §7.8 — нет `innerHTML`; §7.12 — `observe()` с дебаунсом 250 мс в `onload`, отписка в `onunload`; §8.3 — сканеры добавлены; §7.10 — «+» работает через DOM-оверлей. Расхождения: D8, D9, D12–D14.
- **Drift-check**: `README.md` обновлён (команды `test:run`, `lint`); `Docs/.../infrastructure/build-and-release.md` всё ещё перечисляет только `build`/`lint` и не упоминает тесты в CI — мелкий доковый дрейф (docs-репозиторий, не входит в коммит кода).
- **Scope-check**: `git show --name-only c670b1c` — 126 файлов, все относятся к фиче (`src/`, `tests/`, `reports/`, `human-tests/`, `package*.json`, `styles.css`, `README.md`, `LICENSE`, `eslint.config.mts`, `tsconfig.json`, `vitest.config.ts`, `.github/workflows/lint.yml`). `main.js` не закоммичен. Лишних фич вне спеки не найдено. Рабочее дерево после проверки: изменён только `human-tests/FEATURE.md` (тестовый артефакт), прод-код не тронут.
- **Handoff-check**: все 9 заявленных исправлений присутствуют; #8 — частично (D9). Блокеров нет.

## 7. Human-тесты

Обновлён `human-tests/FEATURE.md`: сняты устаревшие «текущие факты» (команды отсутствуют, prompt, строка), добавлены:
- **TC-12** — форма создания/редактирования видна в Obsidian (проверка `window.Modal`/D15).
- **TC-13** — название и меню «Источник» открывают строку пункта (D13).
- **TC-8** — Notice при первой смене языка (D9).

Остаются обязательными: TC-1…TC-3 (реальные «+» desktop/mobile), TC-6 (delete/rename/дебаунс), TC-7 (перенос файла), TC-9 (boost/квадрант в файле), TC-10 (конфликт), TC-11 (1000 задач), TC-12 (форма), TC-13 (строка).

## 8. Вердикт

**passed.** Гейты зелёные: typecheck 0, 352/352 тестов, 0 ошибок линта, build 0, `main.js` не в git. Все блокирующие дефекты предыдущего отчёта (D1–D6) закрыты и подтверждены тестами/кодом. Заявленный фикс #8 (§7.11 `Notice`) выполнен частично — уведомление не показывается при первой смене языка (D9); это не блокирует приёмку, но должно быть исправлено. Остаточные не-блокирующие замечания: D8, D11–D14. Отдельно требуется ручная проверка формы в реальном Obsidian (D15): если `window.Modal` недоступен и форма не видна, FR-16/FR-17 должны быть переоткрыты как блокер.
