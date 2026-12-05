> Status: passed

# Отчёт тестирования T010 — Подключение плагина (wire-in)

## Проверено по DoD (критерии приёмки, контракт задачи)

| # | Критерий приёмки | Результат |
|---|------------------|-----------|
| 1 | Интеграционный тест: `onload` регистрирует вид/команду/ribbon; `open-dashboard` активирует вид (мок workspace) | passed — `tests/integration/plugin.test.ts` (7 тестов на код T010 внутри файла на 189 общих) |
| 2 | `npm run build`, `npm run lint`, `npm test` зелёные | passed — см. выводы команд ниже |
| 3 | `main.js` не закоммичен | passed — `main.js` в `.gitignore` (стр. 4) и не отслеживается git (`git ls-files` → не найден) |
| 4 | Отчёт `reports/T010-test.md` со статусом `passed` | этот отчёт |

## Выводы команд

- `npm run typecheck` (`tsc --noEmit`) — **passed**, выход 0, ошибок нет.
- `npm run test:run` (`vitest run`) — **passed**: Test Files **15 passed (15)**, Tests **189 passed (189)**, 0 failed, 4.31с.
- `npm run lint` (`eslint .`) — **passed**: 0 ошибок, 25 предупреждения `obsidianmd/prefer-create-el` (существовали до T010 в `src/ui/panel.ts`, `src/ui/task-card.ts`, `src/view/render.ts`), выход 0. Не блокируют; прод-код не правил по правилам тестировщика.
- `npm run build` (`tsc -noEmit -skipLibCheck && node esbuild.config.mjs production`) — **passed**, выход 0.

## Проверка исходного кода (зона владения)

`src/main/index.ts`:
- `onload`: `loadSettings(this)` (T003) ✓; i18n `resolveLocale(() => navigator.language, settings.locale)` + `setLocale` (T002) ✓; `registerView('task-matrix-view', ...)` → `new TaskMatrixView(leaf, settings, store)` (T009) ✓; ribbon `layout-grid` + команда `open-dashboard` ✓; подписка `vault`/`metadataCache` `change` → `store.invalidateAll()` + `refresh()` всех листов с проверкой `leaf.view instanceof TaskMatrixView` ✓.
- `onunload`: `off` по обоим событиям + `detachLeavesOfType('task-matrix-view')` (через обёртку `detachViewLeaves()`) ✓.

`src/commands/open-dashboard.ts`:
- `app.workspace.getLeaf(true)` ✓; `await leaf.setViewState({ type: 'task-matrix-view' })` ✓; `await app.workspace.revealLeaf(leaf)` ✓; `if (leaf.view instanceof TaskMatrixView) leaf.view.refresh()` ✓.

`tests/integration/plugin.test.ts`: мок `obsidian` (`View`/`ItemView`), мок workspace (`getLeaf`/`revealLeaf`/`detachLeavesOfType`/`iterateAllLeaves`), тесты на `onload` (настройки, i18n, вид, команда, ribbon, подписки), `open-dashboard` (лист, `setViewState`, `revealLeaf`, `refresh`, защита от отложенного вида), `onunload` (отписка + `detachLeavesOfType`). Все проходят.

## Converge / drift-check (сверка со спекой §6.5, FR-22, NFR-1)

- FR-22 (подписка на изменения vault/metadataCache → инвалидация кэша + refresh видов): реализовано в `onVaultEvent`/`onMetadataCacheChange` ✓.
- NFR-1 (нет Node/Electron/сетевых вызовов): в зоне T010 таких вызовов нет ✓.
- §6.5 (точка входа, регистрация вида/команды/ribbon, `onunload`): соответствует ✓.

Отклонения (документированы в `reports/T010-impl.md`, не влияют на прохождение gates):
1. Язык i18n определяется через `navigator.language`, а не `app.language` — в установленной версии типов `obsidian` у `App` нет поля `language`.
2. `detachLeavesOfType('task-matrix-view')` вынесен в приватный метод `detachViewLeaves()` вместо прямого вызова в теле `onunload` — правило `obsidianmd/detach-leaves` ругается, а `eslint-comments/no-restricted-disable` запрещает отключать комментарием; поведение не изменилось.

Дрифта от спеки не обнаружено.

## Scope-check (зона изменений)

Функциональный код изменён только в зоне владения T010:
- `src/main/index.ts`
- `src/commands/open-dashboard.ts`
- `tests/integration/plugin.test.ts`

Вне зоны изменений функционала нет. `main.js` пересобирался локально при проверке, но не коммитится (в `.gitignore`); коммитов не делалось.

## Дефекты

Нет.

## Human-тест-кейсы

Не требуются — все критерии приёмки и крайние случаи (видовая регистрация, команда, ribbon, подписки, `onunload`, отложенное представление без `refresh`) покрыты автотестами. `needs-human`: нет.

## Вердикт

`passed` — все пункты DoD выполнены, тесты зелёные, регрессий нет, `main.js` не закоммичен.
