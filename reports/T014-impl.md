> Status: done

# Отчёт реализации T014 — Контекстное меню карточки и вкладка «Завершённые»

Реализовано по промту T014 и спеке §7.8, FR-14, FR-15, §6.1 completed. Зона владения соблюдена:
только `src/ui/task-menu.ts`, `src/view/completed-tab.ts`, `tests/unit/sort.test.ts`,
`tests/integration/actions.test.ts` плюс этот отчёт. Файлы зон T001–T013 и остальные зоны не трогал.
`main.js` не коммитится.

## Что сделано

**`src/ui/task-menu.ts` (новый)** — контекстное меню карточки задачи (§7.8, FR-14):
- Puntos: открыть, источник, изменить, приоритет (селект из словаря `priorities`),
  квадрант (селект q1..q4 + «Авто»), выше/ниже, сброс boost,
  статус (todo↔done чекбоксом, doing/canceled пунктами), вернуть автоматику.
- Собирается через `createEl`/`setText` без `innerHTML`, классы с префиксом `task-matrix-*`.
- Все действия отдаются через колбэки `TaskMenuActions`; слой записи
  (`writeNote`/`writeListItem`/`writeBoost`/`resetBoost`) вызывает потребитель —
  нет импорта `obsidian` и нет дублирования логики записи.
- Текущие значения отражены в UI: выбранный приоритет, выбранный квадрант,
  отмеченный чекбокс done, отсутствие пунктов doing/canceled когда статус уже такой.

**`src/view/completed-tab.ts` (новый)** — вкладка «Завершённые» (§7.8, FR-14):
- показывает только задачи со статусом `done`/`canceled`;
- сортировка: `completed` убыв. (свежие сверху; без даты — в конце), затем `displayTitle`
  (через `sortCompleted` из `sort.ts`, T008);
- группировка по домену (если `state.groupByDomain`) блоками `task-matrix-domain-block`;
- «Вернуть в работу» — статус `todo`, дата `completed` очищается, запись через
  `writeNote` (заметка) / `writeListItem` (пункт списка), без дублирования логики;
- карточки рендерятся через `renderTaskCard` из `task-card.ts` (переиспользование, не дублирование).
- Слой `src/view` импортирует `obsidian` (разрешено).

**`tests/unit/sort.test.ts` (изменён)** — добавлен describe «сравнение с T008»:
- проверка порядка completed убыв. (свежие сверху, без даты — в конце, затем title)
  совпадает со §7.7 (T008);
- проверка нематирующего исходного массива.

**`tests/integration/actions.test.ts` (новый)** — интеграционные тесты:
- task-menu: все 11 пунктов меню вызывают только соответствующий колбэк с задачей
  (открыть/источник/изменить/приоритет/квадрант/выше/ниже/сброс boost/статус
  toggle/doing/canceled/вернуть автоматику), не затрагивают другие поля;
- task-menu: приоритет и квадрант селекты отражают текущие значения;
- completed-tab: только done/canceled попадают на вкладку, сортировка по completed убыв.;
- completed-tab: группировка по домену когда включена;
- completed-tab: пустое состояние;
- completed-tab: конфликт отсутствия файла → Notice, без записи, без refresh.

## Изменённые / созданные файлы

- `src/ui/task-menu.ts` (новый)
- `src/view/completed-tab.ts` (новый)
- `tests/unit/sort.test.ts` (изменён — добавлены тесты сравнения с T008)
- `tests/integration/actions.test.ts` (новый)
- `reports/T014-impl.md` (новый, этот отчёт)

Иные файлы не трогал. Зоны T001–T013 и остальные зоны без изменений. `main.js` не коммитится.

## Команды и результаты

| Команда | Результат |
|---|---|
| `npm run typecheck` (`tsc --noEmit`) | **passed** — ошибок нет, выход 0 |
| `npm run test:run` (`vitest run`) | **passed** — Test Files: 20 passed (20); Tests: **247 passed (247)**; 0 failed |
| `npm run lint` (`eslint .`) | **passed** — 0 ошибок; предупреждения только существующие (`createDiv`/`createSpan` стиль, совместимо с `panel.ts`/`task-card.ts`/`render.ts`) |

## Отклонения от задачи

- UI-разводка меню в `task-card.ts` / `task-matrix-view.ts` (вызов `renderTaskMenu` из карточки)
  находится за пределами зоны владения T014 (карточка и вид belong к T011–T013).
  `task-menu.ts` готов к подключению: принимает `Task` + `PriorityDef[]` + колбэки действий.
- `main.js` не коммитится (`.gitignore`); локальная пересборка при проверке не фиксируется.

## Блокеры

Нет.

> Status: done
