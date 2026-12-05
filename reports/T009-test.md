> Status: passed

# Отчёт тестирования T009 — Карточка и дашборд (4 режима)

## Проверено по DoD (критерии приёмки, контракт задачи)

| # | Критерий приёмки | Результат |
|---|------------------|-----------|
| 1 | Интеграционный тест: 4 режима дают ожидаемую структуру (матрица/список, блоки доменов) | passed — `tests/integration/dashboard.test.ts`, 4 теста режимов + крайние случаи |
| 2 | Нет `innerHTML`; `typecheck`/`test` зелёные | passed — см. ниже |
| 3 | Отчёт `reports/T009-test.md` со статусом `passed` | этот отчёт |

## Выводы команд

- `npm run typecheck` (`tsc --noEmit`) — **passed**, выход 0, ошибок нет.
- `npm run test:run` (`vitest run`) — **passed**: Test Files **14 passed (14)**, Tests **180 passed (180)**, 0 failed, ~4с. (в т.ч. `tests/integration/dashboard.test.ts`)
- `npm run lint` (`eslint .`) — **passed**, **0 ошибок**, выход 0. 25 предупреждений `obsidianmd/prefer-create-el` (стилевое предложение использовать `createDiv`/`createSpan` вместо `createEl('div')` в `src/view/render.ts`, `src/ui/panel.ts`, `src/ui/task-card.ts`) — не блокируют, prod-код не правлю по правилам тестировщика.
- Греп `innerHTML` по `src/view/*` и `src/ui/*` — совпадений в коде нет. Упоминания только в комментариях/documentation («без innerHTML»), что соответствует требованию.

## innerHTML (доверяемая проверка)

`src/view/render.ts`, `src/ui/task-card.ts`, `src/ui/panel.ts` собирают DOM через `createEl`/`setText`/`createFragment` (`DocumentFragment`). Реального `innerHTML` в коде нет — только комментарии, фиксирующие правило. DoD п.2 выполнен.

## Converge / drift-check (сверка со спекой §7.8, FR-11, FR-12, FR-13)

- FR-11 (4 режима, независимые переключатели, состояние в `settings.view`): `src/view/state.ts` — `showQuadrants × groupByDomain`, `VIEW_MODES` (matrix-domains/matrix-flat/list-domains/list-flat), `viewModeId()`, `initialViewState(settings)`. Вид подписан на `store.onUpdate` и перерисовывается по `refresh()`. ✓
- FR-12 (карточка): чекбокс, название-ссылка, метаданные (priority/due/effort/energy), прогресс подзадач, бейджи авто/ручной квадрант и boost, кнопка источника, описание в `title` — `src/ui/task-card.ts`. ✓
- FR-13 (переходы): заголовок открывает связанную заметку/источник (`data-link`, `data-line`); кнопка источника открывает файл на строке. ✓
- §7.8 (режимы и рендер): таблица 4 режимов, DOM через `createEl`/`setText` без `innerHTML`, классы префикса `task-matrix-*`, узкий экран `<720px` — одна колонка (медиазапрос в `styles.css`), вкладки «Активные»/«Завершённые», панель (переключатели, вкладки, «+»). ✓

Расхождений (drift) со specs не найдено.

## Scope-check (зона изменений)

Функциональный код изменён только в зоне владения T009:
- `src/view/task-matrix-view.ts`, `src/view/state.ts`, `src/view/render.ts`
- `src/ui/task-card.ts`, `src/ui/panel.ts`
- `styles.css` (мобильная раскладка < 720 px, классы `task-matrix-*`)
- `tests/integration/dashboard.test.ts` (интеграционный тест 4 режимов + крайние случаи)

Вне зоны owner изменены только конфигурационные/инструментальные файлы (не функциональность T009; требуются для запуска `typecheck`/`test`/`lint`):
- `eslint.config.mts` (игнор `tests`), `package.json` (скрипты `test`/`test:run`/`typecheck`, devDeps vitest/eslint/jsdom/vite), `tsconfig.json` (`include` для тестов), `package-lock.json`.

Лишних функциональных изменений вне owned paths не обнаружено.

## Дефекты

Нет.

## Human-тест-кейсы

Не требуются для прохождения gates DoD — все критерии приёмки и крайние случаи (4 режима, вкладка завершённых, пустое состояние, панель, карточка без подзадач/без буста, домен inbox, пустое состояние без корня, активная вкладка скрывает done/canceled) покрыты автотестами. `needs-human`: нет.

Ручная визуальная проверка в dev-vault (матрица и список выглядят корректно, см. DoD задачи п.4) требует среды Obsidian и не входит в автоматизированные gates; может быть выполнена человеком отдельно.

## Вердикт

`passed` — все пункты DoD выполнены, тесты зелёные, регрессий нет.
