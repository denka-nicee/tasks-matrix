> Status: passed

# T018 — Декларативные настройки: целевая перепроверка доработки D1/D2

Ветка: `feature/01-task-matrix`. База: спека `Docs/taskMatrixDocs/roadmap/01-task-matrix.md` (§7.14, §6.3, FR-21), задача `Docs/taskMatrixDocs/roadmap/01-task-matrix/tasks/T018-settings-tab.md`, промт `Docs/taskMatrixDocs/roadmap/01-task-matrix/prompts/T018.md`, impl-отчёт `Docs/taskMatrixDocs/roadmap/01-task-matrix/reports/T018-impl.md`.
Предыдущий вердикт: `passed` (функционал T018), но после него был зафиксирован data-loss edge case D1 и minor D2; запрошена целевая перепроверка доработки.

## Что проверялось (доработка)

### D1 — `addDomain` не перезаписывает существующий `_domain.md`
- Код `src/settings/domain-page.ts` (`addDomain`, ~L183-208): вычисляет `domainFilePath(root, cleanId)` и при наличии существующего файла возвращает `null` без `saveDomain`/`create`/`modify`. Данных (weight/icon/subdomains/defaults) не трогает.
- UI `DomainsPage.renderAddDomain` (~L366-392): при `created === null` показывает `new Notice(t('notice.error'))`, не вызывает `onChange()` и не делает `display()` — существующее состояние не затирается.
- Тест-регрессия `tests/unit/settings-tab.test.ts` «does not overwrite an existing _domain.md when re-adding its id»: сидирует существующий `Tasks/work/_domain.md`, вызывает `addDomain(...,'work','Other')`, ожидает `null` и отсутствие `vault.create`/`vault.modify`.

### D2 — `addEntry` отклоняет пустой/занятый id без записи и без saveData
- Код `src/settings/task-matrix-tab.ts` (`addEntry`, ~L242-252): `id.trim()`; если `id === ''` или `list.some(item => item.id === id)` — возвращает `false` без мутации списка, без `persistDictionary()` и без `update()`. При успехе возвращает `true`.
- UI `dictionaryList().addItem` (~L359-370): при `added === false` показывает `Notice(t('notice.error'))`.
- Модалка `openDictionaryEntryModal` дополнительно валидирует пустой id и нечисловое значение локально (не сабмитит), но основной guard — в `addEntry`.
- Тест-регрессии:
  - «rejects adding an entry whose id is already used»: проверяет все 3 словаря (priorities/efforts/energies), ожидает `false`, длины не изменились, `saves.length === 0`.
  - «rejects an entry with a blank id»: `'  '`, ожидает `false`, список равен дефолту, `saves.length === 0`.

## Команды и результат

| Команда | Результат |
|---|---|
| `npm run typecheck` (`tsc --noEmit`) | exit 0, ошибок нет |
| `npm run test:run` (`vitest run`) | 25 files passed, 301 tests passed, exit 0 |
| `npm run lint` (`eslint .`) | exit 0, 0 errors, 81 warnings (все baseline: `obsidianmd/prefer-create-el`, sentence-case, no-alert; в `src/settings/*` — предупреждения того же типа, не ошибки) |

## Регрессии / полнота покрытия D1/D2

- D1: покрыт unit-тестом на отсутствие перезаписи; поведение UI (Notice, без refresh/onChange) подтверждено чтением кода.
- D2: покрыт unit-тестами на duplicate id (все 3 словаря) и blank id; подтверждено отсутствие persist (`saves.length === 0`) и отсутствие мутации.
- Побочных изменений прод-кода вне owned paths не обнаружено (см. scope-check).

## Converge / drift

- §7.14: `getSettingDefinitions()` декларативен, без I/O; General/Scoring/Dictionaries (`type:'list'`, add/edit/delete/reorder)/Domains (`type:'page'`) — на месте.
- §6.3: дефолты совпадают (`Tasks`, `auto`, `note`, `null`, 1/1/3/14/0.25/preferHigh/0); сохранение через `saveData`/`loadData`.
- FR-21: строковые литералы идут через i18n (`t(...)`), ключи `en`/`ru` используются.
- D1 устраняет риск потери пользовательских данных `_domain.md` при повторном добавлении домена (соответствует ожиданию «добавить домен» без разрушения существующей конфигурации).
- D2 исключает дубли/пустые id в словарях, что предотвращает неоднозначный lookup по id.

## Scope-check

- Owned/затронуто по задаче: `src/settings/task-matrix-tab.ts`, `src/settings/settings-page.ts`, `src/settings/domain-page.ts`, `tests/unit/settings-tab.test.ts`.
- Сопутствующие допустимые изменения в зоне T018: `src/main/index.ts` (только регистрация `addSettingTab`) , `tests/mocks/obsidian.ts` (моки SettingTab/PluginSettingTab/SettingPage/addSettingTab/iterateAllLeaves для тестов).
- Отчёты/human-tests: `reports/T018-test.md`, `human-tests/T018.md`.
- Прод-код вне `src/settings/*` и регистрации в `main/index.ts` не менялся в рамках T018 (по фактической проверке затронутых файлов; грязное дерево содержит и другие задачи ветки, но они вне scope данного вердикта).

## Дефекты

Новых дефектов по D1/D2 не найдено. Ранее отмеченные D1 (data loss при повторном addDomain) и D2 (отсутствие guard на пустой/дубликат id) — устранены, подтверждено кодом и регрессиями.

## Human-тесты

Актуальны: `human-tests/T018.md` (TC-1…TC-7). Особо важны TC-4/TC-7 (домены, повторное добавление существующего id) и TC-6 (mobile, ограничение `window.prompt` на Android WebView).

## Вердикт

**passed** — D1/D2 исправлены, регрессии присутствуют, `typecheck`/`test:run`/`lint` зелёные, расхождений со спекой в проверенной зоне нет.
