> Status: passed

# FEATURE-verify — `01-task-matrix` (проверка доработок после приёмки)

Дата: 2026-12-05. Репозиторий кода: `tasks-matrix`, ветка `feature/01-task-matrix`, коммит `69b4866`.
Спека: `Docs/taskMatrixDocs/roadmap/01-task-matrix.md` (v2, approved).
Предыдущий вердикт: `passed` (коммит `c670b1c`), затем доработки D9/D12/D13/D15 в `69b4866`.
Проверяющий не менял прод-код; правлен только этот отчёт. Диагностические тесты создавались временно и удалены; рабочее дерево после проверки чистое.

## 1. Гейты (фактические числа, коммит `69b4866`)

| Гейт | Команда | Результат |
|---|---|---|
| Typecheck | `npm run typecheck` | exit 0, ошибок нет |
| Тесты | `npm run test:run` | exit 0: **32 файла, 354/354 теста passed** |
| Линт | `npm run lint` | exit 0: **0 errors, 79 warnings** (`obsidianmd/prefer-create-el`, `no-tfile-tfolder-cast`, `no-unused-vars`, `sentence-case`; ошибок нет) |
| Сборка | `npm run build` | exit 0 (`tsc -noEmit -skipLibCheck` + esbuild production), `main.js` 93 467 B |

Дополнительно: `git ls-files main.js` — пусто; `.gitignore` содержит `main.js`; рабочее дерево `git status` чистое.

## 2. Доработки после приёмки (D9 / D12 / D13 / D15)

| # | Что проверялось | Где реализовано | Чем проверено | Итог |
|---|---|---|---|---|
| **D15** | Формы используют `Modal` из `obsidian`, а не `window.Modal` | `src/ui/task-form.ts:21` (`import { …, Modal, … } from 'obsidian'`), `:719` `new Modal(options.app)`; `src/ui/edit-form.ts:17`, `:559` | `tests/unit/form-modal.test.ts` (2 теста); временный диагностический тест со `vi.spyOn(obsidian.Modal.prototype, 'open')` — `open` вызван 1 раз для каждой формы | **закрыт** |
| **D13** | Клик по названию карточки пункта списка открывает файл на строке | `task-matrix-view.ts:137` `onOpenLink → openTaskTarget`; `:230-236` `openTaskTarget` (`linkPath` → файл, иначе `filePath + line`); `:239-244` `openFile` передаёт `{ eState: { line } }` | временный диагностический тест: клик по `.task-matrix-title` пункта списка → `openFile(path, { eState: { line: 3 } })` | **закрыт для названия/иконки карточки** (см. D13-residual) |
| **D12** | Отказ `make-task` для `type: list` — через `t()` | `src/commands/make-task.ts:85` `new Notice(t('notice.make-task-list', { name }))`; ключ в `src/i18n/en.ts:70` и `src/i18n/ru.ts:70`; `t()` подставляет `{name}` | `tests/integration/make-task.test.ts:131,143` (Notice вызван 1 раз, записи/переноса нет) | **закрыт** (см. примечание о тексте) |
| **D9** | `onload` инициализирует `appliedLocale`, первая смена языка показывает `Notice` | `src/main/index.ts:51` `applyLocale(this.settings)`; `settings-page.ts:75-87` `applyLocale` пишет `appliedLocale` и уведомляет при реальной смене; `settings-page.ts:125` `persistSettings` тоже через `applyLocale` | по коду: первый вызов `appliedLocale === undefined` → без Notice, затем `appliedLocale` задан; смена языка → `Notice` | **закрыт** (отдельного автотеста нет, см. примечание) |

### Примечания к доработкам

- **D15 — мок соответствует реальному API.** `tests/mocks/obsidian.ts:204-229` `class Modal` содержит `contentEl`, `containerEl`, `titleEl`, `open()` (добавляет `contentEl` в `body`), `close()` (удаляет), `onOpen`/`onClose` — совпадает с `obsidian` Modal. В `src` и `tests` обращений к `window.Modal` нет (единственное совпадение — комментарий в `form-modal.test.ts:2`); `Modal` импортируется только из `obsidian` (`task-form.ts`, `edit-form.ts`).
- **D15 — тест слабее кода.** Коммитнутый `form-modal.test.ts` проверяет лишь, что форма отрендерена и `isConnected`, но старый код (`window.Modal` + рендер в `container` в `body`) тоже прошёл бы этот тест. Реальное использование `obsidian.Modal` подтверждено только временным спай-тестом. Рекомендация: заменить/дополнить проверку спаем на `obsidian.Modal.prototype.open`.
- **D13-residual (не блокирующий).** Меню карточки по-прежнему открывает без строки: `task-matrix-view.ts:267` `onOpenLink: … this.openFile(task.linkPath ?? task.filePath)` и `:268` `onOpenSource: … this.openFile(task.filePath)` не передают `line`. Временный диагностический тест: меню «Источник» пункта списка → `openFile` вызван без `eState` (строка не передана). Заявленный фикс покрывает только клик по названию/иконке карточки. Коммитнутый `view-actions.test.ts:408-427` проверяет кнопку-источник карточки (`.task-matrix-button-source`, была line-aware и до коммита), а не клик по названию.
- **D12 — текст.** `t('notice.make-task-list', { name })` работает (ключ в обоих словарях, подстановка `{name}` поддержана `src/i18n/index.ts:45-56`), но автотест проверяет только факт `Notice`, не локализованный текст.

## 3. Покрытие FR/NFR (без изменений по существу)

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
| FR-13 Переходы | `task-card.ts`, `task-matrix-view.ts:openTaskTarget/openFile` | `view-actions.test.ts:408` (иконка); название — временный тест | покрыто; меню без строки — D13-residual |
| FR-14 Действия | `src/ui/task-menu.ts` | `integration/actions.test.ts`, `view-actions.test.ts` | покрыто |
| FR-15 Завершённые | `src/view/completed-tab.ts` | `integration/completed-tab.test.ts`, `actions.test.ts` | покрыто |
| FR-16 Создание | `src/ui/task-form.ts`, `ui/prompt.ts` | `integration/create.test.ts`, `view-actions.test.ts`, `unit/form-modal.test.ts` | покрыто (реальная форма — human TC-12) |
| FR-17 Редактирование | `src/ui/edit-form.ts` | `integration/edit.test.ts`, `unit/form-modal.test.ts` | покрыто |
| FR-18 «Сделать задачей» | `src/commands/make-task.ts` | `integration/make-task.test.ts` | покрыто; `domain` не пишется — D8 (осознанно) |
| FR-19 Справочник | `src/commands/open-field-reference.ts` | `integration/edit.test.ts` | покрыто |
| FR-20 Шаблон свойств | `src/commands/insert-properties.ts` | `integration/edit.test.ts` | покрыто |
| FR-21 Локализация | `src/i18n/*`, `settings/settings-page.ts` | `unit/i18n.test.ts`, `unit/settings-tab.test.ts` | покрыто; `navigator.language` — D14 |
| FR-22 Обновление | `task-store.observe()` подключён | `integration/plugin.test.ts`, `store.test.ts` | покрыто |
| FR-23 Идентичность | `core/ids.ts`, `data/write-list.ts` | `unit/ids.test.ts`, `integration/write-list.test.ts` | покрыто |

NFR: сборка/линт/тест/тайпчек зелёные (NFR-10); нет сети/`eval`/`innerHTML`, `model`/`core` без `obsidian` (`forbidden.test.ts`, NFR-6/9); мобильная раскладка, реальные записи и конфликты — human-тесты (спека §10). Без изменений.

## 4. Остаточные не-блокирующие наблюдения (D8, D11, D14)

### D8 (осознанное отклонение) — при «Сделать задачей» не пишется `domain`
- Где: `src/commands/make-task.ts:100-107` — `changes = { type: 'task' }`; домен выводится из пути (`§7.2`), `writeNote` не пишет `domain`.
- Оценка: **осознанное отклонение** от буквального §7.9/FR-18; функционально задача попадает в нужный домен. Задокументировано в коде (`make-task.ts:4-11`). Не дефект, но спека не отражает это явно.

### D11 (косметика) — форма не обновляет снимок `domains` после «+»
- Где: `src/ui/task-form.ts:295-308` — после `appendOption(domainSelect, value)` и `refreshSubdomains()` массив `domains` не пополняется, поэтому `refreshSubdomains` (`:334-337`) не находит новый домен.
- Воспроизведение: форма → «+» Domain → `Health` → выбрать `Health` → список поддоменов пуст; переключить домен и обратно — поддомен исчезает до переоткрытия формы.
- Оценка: **дефект косметический**; данные в `_domain.md` пишутся. Не блокирует.

### D14 (расхождение со спекой) — язык по `navigator.language`, не по `getLanguage()`
- Где: `src/settings/settings-page.ts:76-80` (`applyLocale`), `src/view/task-matrix-view.ts` (`resolveViewLocale`).
- Оценка: **расхождение с §7.11** («`getLanguage()` → `ru*` = ru»). На практике зависит от Electron; при `locale: auto` и несовпадении системной и интерфейсной локали возможен неверный выбор. Не блокирует, но требует решения (исправить на `getLanguage()` или зафиксировать в спеке).

## 5. Converge / drift / scope / handoff

- **Converge**: D15/D12/D9 закрыты по коду; D13 закрыт для названия/иконки карточки, но не для меню (D13-residual). Расхождения со спекой: D8, D11, D14.
- **Drift-check**: `README.md` содержит команды `test:run`/`lint`; `Docs/.../infrastructure/build-and-release.md` не упоминает тесты в CI — мелкий доковый дрейф (docs-репозиторий, вне коммита кода).
- **Scope-check**: `git show --name-only 69b4866` — 11 файлов, все относятся к D9/D12/D13/D15: `src/commands/make-task.ts`, `src/i18n/en.ts`, `src/i18n/ru.ts`, `src/main/index.ts`, `src/ui/edit-form.ts`, `src/ui/task-form.ts`, `src/view/task-matrix-view.ts`, `tests/mocks/obsidian.ts`, `tests/unit/form-modal.test.ts`, `reports/FEATURE-verify.md`, `human-tests/FEATURE.md`. Лишних правок вне темы нет. `main.js` не в git.
- **Handoff-check**: все 4 заявленных пункта присутствуют в коде; D15 закрыт и подтверждён. Пункт D13 выполнен частично (меню), пункт 4 (D9) корректен по коду без отдельного автотеста.

## 6. Human-тесты

Актуальный набор — `human-tests/FEATURE.md`. После закрытия D15 автоматической проверкой пункт про видимость формы (TC-12) становится подтверждающим, но остаются обязательными по спеке §10: мобильная раскладка (TC-1…TC-3), реальная запись в файлы (TC-9), конфликт (TC-10), перенос файла (TC-7), delete/rename/дебаунс (TC-6), 1000 задач (TC-11). D13-residual (меню «Источник» на строке) стоит добавить в ручную проверку вместе с TC-13.

## 7. Вердикт

**passed.** Гейты зелёные: typecheck 0, **354/354 тестов (32 файла)**, 0 ошибок линта (79 warnings), build 0, `main.js` (93 467 B) не в git. **D15 закрыт** (формы импортируют `Modal` из `obsidian`; подтверждено спай-тестом на `obsidian.Modal.prototype.open`; `window.Modal` в `src`/`tests` отсутствует). D12 закрыт (`t('notice.make-task-list')`). D9 закрыт по коду (`applyLocale` в `onload`). D13 закрыт для клика по названию/иконке карточки; остаётся не-блокирующий D13-residual — меню «Открыть/Источник» пункта списка открывает без строки. Остаточные не-блокирующие замечания: D8 (осознанное отклонение), D11 (косметика), D14 (расхождение §7.11). Блокеров нет.
