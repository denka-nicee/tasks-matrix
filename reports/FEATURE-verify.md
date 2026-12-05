> Status: failed

# FEATURE-verify — `01-task-matrix` (сквозная проверка T001–T021)

Дата: 2026-12-05. Ветка кода: `feature/01-task-matrix`.
Сверка: `Docs/taskMatrixDocs/roadmap/01-task-matrix.md` (спека v2, approved), ТЗ v0.4, план `tasks/_index.md`.
Проверяющий не менял прод-код; тесты и отчёты — единственные правки (диагностический набор создавался и удалён после прогона).

## 1. Гейты (фактические числа)

| Гейт | Команда | Результат |
|---|---|---|
| Typecheck | `npm run typecheck` | exit 0, ошибок нет |
| Тесты | `npm run test:run` | exit 0: **29/29 файлов, 341/341 тестов passed** |
| Линт | `npm run lint` | exit 0: **0 errors, 83 warnings** (`obsidianmd/prefer-create-el`, `no-tfile-tfolder-cast`, `sentence-case`; ошибок нет) |
| Сборка | `npm run build` | exit 0 (`tsc -noEmit -skipLibCheck` + esbuild production, `main.js` 91 073 B) |

Дополнительно проверено: `git ls-files main.js` — пусто; `.gitignore` содержит `main.js`; `manifest.json`/`versions.json`/`package.json` валидны и согласованы (0.1.0 / 1.13.0); `.github/workflows/{lint,release}.yml` на месте; LICENSE MIT; README на английском.

## 2. Покрытие FR

| FR | Где реализовано | Тест | Статус |
|---|---|---|---|
| FR-1 Обнаружение | `src/data/scan.ts` (`scanVault`, `walkFolder`) | `tests/integration/scan.test.ts` | покрыто |
| FR-2 Заметка-задача | `src/core/parse-note.ts`, `data/task-store.ts:buildNoteTask` | `unit/parse-note.test.ts`, `integration/scan.test.ts` | покрыто |
| FR-3 Файл-список | `src/core/parse-list.ts` | `unit/parse-list.test.ts` | покрыто |
| FR-4 Домены | `src/core/domain.ts`, `task-store:loadDomainDefs` | `unit/domain.test.ts`, `integration/store.test.ts` | покрыто |
| FR-5 Поддомены | `domain.ts:subdomainIdOfPath`, `task-store:build*Tasks` | `unit/domain.test.ts`, `integration/store.test.ts` | покрыто |
| FR-6 Наследование | `src/core/inheritance.ts` | `unit/inheritance.test.ts` | покрыто |
| FR-7 Квадрант | `src/core/quadrant.ts` | `unit/quadrant.test.ts` | покрыто |
| FR-8 Скоринг | `src/core/scoring.ts` | `unit/scoring.test.ts` | покрыто |
| FR-9 Сортировка | `src/core/sort.ts` | `unit/sort.test.ts` | покрыто |
| FR-10 Ручной порядок | `core/boost.ts`, `view/reorder.ts`, `view:move()` | `unit/boost.test.ts`, `integration/view-actions.test.ts` | покрыто |
| FR-11 Режимы | `view/state.ts`, `ui/panel.ts`, `view:panelActions` | `integration/dashboard.test.ts`, `integration/view-actions.test.ts` | покрыто (см. §3) |
| FR-12 Карточка | `src/ui/task-card.ts` | `integration/dashboard.test.ts`, `unit/a11y.test.ts` | покрыто |
| FR-13 Переходы | `task-card.ts`, `view:openFile` | `integration/dashboard.test.ts` (только `data-line`) | **частично: строка не открывается (D3)** |
| FR-14 Действия | `src/ui/task-menu.ts`, `view:menuActions` | `integration/actions.test.ts`, `view-actions.test.ts` | покрыто |
| FR-15 Завершённые | `src/view/completed-tab.ts` | `integration/completed-tab.test.ts`, `actions.test.ts` | покрыто |
| FR-16 Создание | `src/ui/task-form.ts` | `integration/create.test.ts`, `view-actions.test.ts` | **частично: «+» через `window.prompt` (D1), ошибки не ловятся (D7)** |
| FR-17 Редактирование | `src/ui/edit-form.ts` | `integration/edit.test.ts` | покрыто |
| FR-18 «Сделать задачей» | `src/commands/make-task.ts` | `integration/make-task.test.ts` | частично: `domain` не пишется (D8) |
| FR-19 Справочник | `src/commands/open-field-reference.ts` | `integration/edit.test.ts` (describe) | покрыто |
| FR-20 Шаблон свойств | `src/commands/insert-properties.ts` | `integration/edit.test.ts` (describe) | покрыто |
| FR-21 Локализация | `src/i18n/*`, `settings/settings-page.ts:applyLocale` | `unit/i18n.test.ts`, `unit/settings-tab.test.ts` | частично: нет `Notice` при смене языка (D9) |
| FR-22 Обновление | `task-store.observe()` — **не подключён**; `main/index.ts` слушает только `change` | `integration/plugin.test.ts`, `unit/cache.test.ts` | **частично: дебаунс не в рантайме, delete/rename не обрабатываются (D4)** |
| FR-23 Идентичность | `core/ids.ts`, `data/write-list.ts` | `unit/ids.test.ts`, `integration/write-list.test.ts` | покрыто |

## 3. Покрытие NFR

| NFR | Где реализовано | Тест | Статус |
|---|---|---|---|
| NFR-1 Мобильность | `manifest.isDesktopOnly=false`; в `src` нет `node:*`/`fs`/`path`/`electron` (rg) | — (ручная проверка) | покрыто, автотеста нет |
| NFR-2 Производительность | `view/render.ts` (DocumentFragment), `data/cache.ts` | `integration/perf.test.ts` (2000 мс в jsdom — не 500 мс), human T020 | частично, замер только jsdom |
| NFR-3 Целостность | `write-note.ts`, `write-list.ts` (конфликт → Notice) | `integration/write-frontmatter.test.ts`, `write-list.test.ts`, `view-actions.test.ts` | покрыто |
| NFR-4 Форматирование | `write-list.ts`, `insert-properties.ts` | `integration/write-list.test.ts` (CRLF/LF, параметры) | покрыто |
| NFR-5 Ошибки данных | `parse-*`, `task-store` try/catch, `perf.test.ts` | `integration/perf.test.ts` | покрыто |
| NFR-6 Приватность | нет `fetch`/`requestUrl`/`eval`/телеметрии (rg); **есть `innerHTML`** | — | **частично (D5)** |
| NFR-7 Доступность | `ui/a11y.ts`, `styles.css` (44 px, media 719 px) | `unit/a11y.test.ts` | покрыто |
| NFR-8 Каталог | manifest/LICENSE/README/release.yml, `main.js` не в git | проверено вручную | покрыто |
| NFR-9 Тестируемость | `src/model`, `src/core` без `obsidian` (rg) | — (автотеста нет) | покрыто, автотеста нет |
| NFR-10 Сборка | build/lint/test зелёные | — | **частично: CI не гоняет тесты (D6)** |

## 4. Дефекты

### D1 (блокирующий) — «+» в форме и в настройках доменов использует `window.prompt`, который в Obsidian (Electron) бросает исключение
- Где: `src/ui/task-form.ts:296, 350, 417, 473, 514`; `src/settings/domain-page.ts:325, 379`.
- Почему: Obsidian desktop — Electron, `window.prompt` не поддерживается (`Uncaught Error: prompt() is and will not be supported`); на mobile WebView поведение тоже не гарантировано. Обработчики оформлены как `void (async () => { ... })()` без `try/catch`, поэтому исключение уходит в unhandled rejection: значение не добавляется, пользователь не видит ошибки.
- Воспроизведение:
  1. `npm run build`, установить `main.js`/`manifest.json`/`styles.css` в dev-vault, включить плагин.
  2. Открыть дашборд → «+» → форма создания.
  3. Нажать «+» у поля Priority (или Effort/Energy/Domain/Subdomain).
  4. Ожидалось (FR-16, §7.10): новое значение появляется в селекте и сохраняется в настройках/доменах. Факт: в консоли `Uncaught Error: prompt() is and will not be supported`, значение не добавлено.
- Почему не поймано тестами: `tests/integration/view-actions.test.ts:368` и `tests/integration/create.test.ts` мокают `window.prompt`, поэтому зелёные.

### D2 (блокирующий) — не зарегистрированы команды `add-task` и `open-completed` (§6.5)
- Где: `src/main/index.ts` — только `open-dashboard`, `make-task`, `open-field-reference`, `insert-properties`; ключи `cmd.add-task`, `cmd.open-completed` есть в `src/i18n/{en,ru}.ts`, но не используются.
- Воспроизведение: Command palette → поиск «Add task» / «Open completed» — команд нет.

### D3 (блокирующий) — FR-13: источник не открывается на строке пункта
- Где: `src/view/task-matrix-view.ts:226-231` — `openFile(path)` без `eState.line`; `task-card.ts` выставляет `data-line`, но обработчик `onOpenSource` его не передаёт.
- Воспроизведение: файл-список с ≥10 пунктами → у любого пункта нажать иконку источника → открывается начало файла, а не строка пункта.

### D4 (блокирующий) — FR-22: дебаунс 250 мс и события delete/rename не подключены
- Где: `src/data/task-store.ts:137-154` (`observe()`) не вызывается из `src/main/index.ts:95-96`, где подписка идёт напрямую на `change` без дебаунса и без `delete`/`rename`.
- Воспроизведение: открыть дашборд, удалить/переименовать файл задачи вне Obsidian-UI (или через файловый менеджер) — карточка остаётся в виде; при серии быстрых сохранений вид перестраивается на каждое событие.

### D5 (блокирующий по §7.8/NFR-6) — `innerHTML` в прод-коде
- Где: `src/ui/task-form.ts:333` — `subdomainSelect.innerHTML = '';` (очистка перед пересборкой). Спека §7.8: «никакого `innerHTML`»; NFR-6: «нет динамического HTML».

### D6 (блокирующий по NFR-10/§8.3) — CI не запускает тесты
- Где: `.github/workflows/lint.yml` — `npm ci`, `npm run build --if-present`, `npm run lint`; `npm run test:run` отсутствует, хотя §8.3 требует «`npm run build`, `npm run lint`, `npm test` в CI».

### D7 (средний) — ошибки «+» глотаются (unhandled rejection)
- Где: `src/ui/task-form.ts:294-303, 347-356, 415-423, 471-479, 512-520`. `await onAdd?.(...)` без `catch`; при сбое `vault.createFolder`/`processFrontMatter` (`task-matrix-view.ts:445-481`) пользователь не получит `Notice`, а в консоли будет unhandled rejection.
- Воспроизведение: дать плагину read-only vault (или заблокировать создание папки) → «+» у Domain → папка не создана, сообщения нет.

### D8 (средний) — FR-18/§7.9: при «Сделать задачей» не пишется `domain`
- Где: `src/commands/make-task.ts` пишет только `type: task`; `src/data/write-note.ts:applyTaskChanges` явно пропускает `domain` (комментарий-обоснование). §7.9: «`type: task`, `domain` — при создании/«Сделать задачей»». Спека внутренне противоречива (§7.2 выводит домен из пути), отклонение задокументировано в коде, но не в спеке.

### D9 (низкий) — §7.11: нет `Notice` при смене языка
- Где: `src/settings/settings-page.ts:persistSettings` вызывает `setLocale` и `saveData`, но не уведомляет, что имена команд обновятся после перезагрузки Obsidian.

### D10 (низкий) — нет автотестов из §8.3 (скан кода)
- Требуются тесты-сканеры `src/**/*.ts` на `fs`/`path`/`child_process`/`electron`/`node:*` и на `fetch`/`XMLHttpRequest`/`requestUrl`/`eval`; таких тестов нет (проверено rg по `tests`).

### D11 (низкий, гигиена)
- После «+» поддомена/домена `domains`-снимок формы не обновляется (`task-form.ts:329-345`), новый поддомен пропадает из селекта при переключении домена до переоткрытия формы.
- Мёртвый код: `src/view/state.ts:viewModeId`, `VIEW_MODES` не используются.
- Комментарии тестов ссылаются на несуществующий «NFR-13» (`tests/integration/perf.test.ts:2`, отчёты T020).
- Вся реализация (`src`, `tests`, `reports`, `human-tests`) — untracked: в ветке закоммичен только scaffold. Для мержа нужно закоммитить (артефакт процесса, не дефект кода).

## 5. Converge / drift-check

- FR-11 (заявленный фикс): подтверждено тестом — переключатели и вкладка меняют `settings.view` и вызывают `persist`, плагин передаёт колбэк `saveData` в конструктор вида (`main/index.ts:44-48`). Состояние читается из `settings.view` при открытии (`state.ts:initialViewState`). ✔
- FR-16 (заявленный фикс): `addDictionaryValue` корректно дополняет `priorities`/`efforts`/`energies`, создаёт папку домена и `_domain.md`, дописывает поддомен; `appendOption` добавляет и выбирает опцию — подтверждено тестом для priority/effort/energy. ✘ в рантайме из-за D1 (ввод значения) и D7 (ошибки).
- `store.observe()` реализован и покрыт unit-тестом, но не подключён → спека §7.12/FR-22 выполнена лишь частично (D4).
- `main.js` в `.gitignore`, не в git — соответствует NFR-8; `human-tests/` содержит T009, T014, T018, T019, T020, T021.
- Evergreen-доки (`Docs/.../infrastructure/build-and-release.md`) описывают CI как build+lint — согласовано с фактом, но расходится со спекой §8.3 (D6).
- §11 «открытые вопросы»: 14 решений реализованы (формула, boost, энергия, глубина папок, ISO/DD.MM.YYYY, `depends_on` игнорируется, `completed`, `id`, декларативные настройки, словари, язык файла, смена языка, область сканирования, срочность). Не реализованы буквально п.9 в части «домены — страница с чтением vault» — реализовано (`domain-page.ts`), но добавление домена/поддомена упирается в D1.

## 6. Scope-check

- Изменения соответствуют `owned paths` задач: `src/{model,core,data,i18n,view,ui,settings,commands,main}`, `tests/*`, `styles.css`, `README.md`, `eslint.config.mts`, `tsconfig.json`, `package.json`, `.github/*`.
- Лишних фич вне спеки не найдено: все модули соответствуют §6–§7 (`description.ts` — §7.12, `a11y.ts` — NFR-7, `empty-state.ts` — §7.13, `panel.ts` — §7.8).
- Сверх спеки: дополнительные тесты (`cache`, `a11y`, `settings-tab`, `ids`, `smoke`, `dashboard`, `store`, `plugin`) — полезно, не дрейф.
- Недостающие элементы спеки: команды `add-task`/`open-completed` (D2), открытие на строке (D3), дебаунс-подписка (D4), тесты-сканеры §8.3 (D10).

## 7. Human-тесты

Сводный список: `human-tests/FEATURE.md` (плюс существующие `T009.md`, `T014.md`, `T018.md`, `T019.md`, `T020.md`, `T021.md`).
Не хватает для приёмки: реальная проверка «+» в Obsidian desktop/mobile (D1), открытие источника на строке (D3), наличие команд (D2), обновление вида при удалении/переименовании файла (D4), «Сделать задачей» с переносом файла извне корня, замер NFR-2 в реальном Obsidian (есть в T020), мобильная раскладка (есть в T019).

## 8. Вердикт

**failed.** Гейты (typecheck/test/lint/build) зелёные, но есть блокирующие расхождения со спекой: FR-16 «+» неработоспособен в Electron (D1), отсутствуют команды §6.5 (D2), FR-13 без перехода на строку (D3), FR-22 без дебаунса/delete/rename (D4), `innerHTML` в прод-коде (D5), CI без тестов (D6). Требуется доработка и повторная верификация.
