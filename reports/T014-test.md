> Status: passed

# Отчёт верификации T014 — Контекстное меню карточки и вкладка «Завершённые»

## Проверялось по DoD

| DoD п. | Критерий | Результат |
|---|---|---|
| 1 | Все пункты меню меняют только целевые поля; сортировка завершённых по дате | passed ( автотесты `tests/integration/actions.test.ts` + `tests/unit/sort.test.ts`) |
| 2 | `typecheck`/`test` зелёные | passed |
| 3 | Отчёт `reports/T014-test.md` со статусом | passed (этот файл) |

## Команды и результаты

- `npm run typecheck` (`tsc --noEmit`) — **passed**, выход 0, ошибок нет.
- `npm run test:run` (`vitest run`) — **passed**: Test Files: 21 passed (21); Tests: **249 passed (249)**; 0 failed.
  - Новое покрытие T014: `tests/integration/actions.test.ts` (все 11 пунктов меню через `TaskMenuActions`, приоритет/квадрант отражают текущие значения, done/canceled-кнопки скрыты при соответствующем статусе, completed-tab — фильтр done/canceled, сортировка убыв., группировка по домену, пустое состояние, конфликт файла → Notice без записи) и `tests/unit/sort.test.ts` (sortCompleted убыв., без даты — в конец, затем title, не мутирует исходный массив).
  - Добавлено: `tests/integration/completed-tab.test.ts` — хэппи-путь «Вернуть в работу» (заметка: `writeNote(..., { status: 'todo' })`; список: `writeListItem(..., 3, { status: 'todo' })`; `Notice` не показывается). Реальное выполнение записи не поддерживается mock'ом Obsidian (`fileManager === null`, `vault.read` → `''`), поэтому Write-модули замоканы как no-op и проверяется вызов с `{ status: 'todo' }` (за который в `write-note.ts`/`write-list.ts` удаляется `completed`).
- `npm run lint` (`eslint .`) — **passed**: 0 ошибок; 37 предупреждений — только существующие стилевые (`prefer-create-el`), включая файлы, которые я не трогал (`panel.ts`, `task-card.ts`, `render.ts`). Тестовые файлы в `globalIgnores` не линтуются.

## Проверка кода зоны владения

**`src/ui/task-menu.ts`** — пункт 4 DoD:
- все пункты (открыть, источник, изменить, приоритет, квадрант, выше/ниже, сброс boost, статус toggle/doing/canceled, вернуть автоматику) отдаются через колбэки `TaskMenuActions` и вызываются только с задачей, без побочных эффектов на другие поля;
- нет импорта `obsidian`;
- нет дублирования логики записи (`writeNote`/`writeListItem`/`writeBoost`/`resetBoost` вызываются потребителем).

**`src/view/completed-tab.ts`** — пункт 5 DoD:
- показывает только `done`/`canceled`;
- сортировка `completed` убыв. через `sortCompleted` (свежие сверху, без даты — в конец, затем `displayTitle`);
- группировка по домену блоками `task-matrix-domain-block` при `state.groupByDomain`;
- «Вернуть в работу»: статус `todo`, `completed` очищается, запись через `writeNote` (заметка) / `writeListItem` (список);
- карточки через `renderTaskCard` (переиспользование, не дублирование);
- импорт `obsidian` в слое `src/view` разрешён.

## Converge / drift-check / scope-check

- **Converge**: реализация соответствует спеке §7.8, FR-14, FR-15, §6.1 completed — меню через колбэки без записи, вкладка фильтрует/сортирует/группирует, «Вернуть в работу» пишет через `writeNote`/`writeListItem`.
- **Drift-check**: evergreen-доков в репозитории нет (папки `Docs/` отсутствуют); правок в dokumenty не требуется.
- **Scope-check**: прод-код не изменён. Добавлен только тестовый файл `tests/integration/completed-tab.test.ts`. Изменений вне owned paths задачи нет; зоны T001–T013 и остальные зоны без изменений. Подключение меню в `task-card.ts`/`task-matrix-view.ts` остаётся вне зоны T014 (T011–T013), обозначено в отчёте реализации.

## Дефекты

Нет.

## Human-тест-кейсы

Поведение, проверяемое только человеком (реальный рендер в dev-vault, подключение меню в карточку, persistent запись): `human-tests/T014.md` (TC-1…TC-6). Требуется подключение меню к карточке (задачи T011–T013).

> Status: passed
