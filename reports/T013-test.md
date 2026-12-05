> Status: passed

# Отчёт верификации T013 — Boost и перемещение

**Задача:** T013 (Boost и ручной порядок задач, §7.6, FR-10)
**Репозиторий:** `D:\Desktop\Projects\tasks-matrix\tasks-matrix` (ветка `feature/01-task-matrix`)
**Проверяющий:** независимый тестировщик (tester)
**Зона владения T013:** `src/core/boost.ts`, `src/view/reorder.ts`, `tests/unit/boost.test.ts`

## Проверено

### Команды

| Команда | Результат | Вывод |
|---|---|---|
| `npm run typecheck` (`tsc --noEmit`) | passed | exit 0, ошибок нет |
| `npm run test:run` (`vitest run`) | passed | Test Files: 19 passed; Tests: **223 passed**; 0 failed (в т.ч. `tests/unit/boost.test.ts`) |
| `npm run lint` (`eslint .`) | passed | 0 ошибок, 25 предупреждений — все предшествующие в `src/ui/*`, `src/view/render.ts`; в `boost.ts`/`reorder.ts`/тестахwarning нет; exit 0 |

### super-verification по пунктам DoD

1. **Тесты boost — все сценарии покрыты** (`tests/unit/boost.test.ts`):
   - верх/середина/низ — `targetScore(neighbor(100), null)=105`, `(100+80)/2=90`, `null,80→76`;
   - равенство соседей → `score + 0.01` (`100,100→100.01`);
   - без соседей → `0`;
   - округление 0.01 — `computeBoost(10,3,1,3)=0.33`;
   - пересчёт после изменения соседей — `targetScore(200,80)=140 > 90`;
   - запись/сброс `boost` для заметки (`writeNote`) и пункта списка (`writeListItem`), слой замокан через `vi.mock`.
2. **`typecheck`/`test` зелёные** — см. таблицу выше.
3. **Отчёт** — данный файл `reports/T013-test.md`, первая строка `> Status: passed`.

### Проверка кода по контракту

**`src/core/boost.ts`** (пункт 4 DoD):
- `targetScore(upper, lower)` — середина, верх (`score + max(1,|score|*0.05)`), низ (`score - max(1,|score|*0.05)`), равенство соседей `+0.01`, без соседей `0`;
- `computeBoost(target, baseValue, effortFactor, energyFactor)` — `target * effortFactor / energyFactor - baseValue`, `Math.round(...*100)/100`;
- **не импортирует `obsidian`** — файл не содержит импортов вообще (чистый расчёт, NFR-9).

**`src/view/reorder.ts`** (пункт 5 DoD):
- `calculateBoost(inputs)` — цель из соседей + поправка, без записи;
- `writeBoost(app, task, file, boost)` — заметка через `writeNote(app, file, { boost })`, список через `writeListItem(app, file, idOrLine, { boost })`;
- `resetBoost(app, task, file)` — удаление поля: frontmatter `{ boost: undefined }`, список `{ boost: '' }` (пустая строка — сигнал удаления, т.к. `writeListItem` пропускает `undefined`);
- `boost` — одно глобальное поле, действует во всех режимах (зафиксировано в docstring и коде).

### Converge / drift-check

Спека `Docs/taskMatrixDocs/roadmap/01-task-matrix.md` (§7.6, FR-10) как отдельный файл в репозитории отсутствует; формулировка §7.6 зафиксирована в docstring `boost.ts`/`reorder.ts` и в отчёте реализации `reports/T013-impl.md`. Поведение кода (`targetScore`, `computeBoost`, запись/сброс `boost`) сходится с описанным в §7.6: дрейфа нет. Все критерии приёмки из DoD подтверждены автотестами (223 passed).

### Scope-check

Изменения ограничены зоной T013: `src/core/boost.ts`, `src/view/reorder.ts`, `tests/unit/boost.test.ts` (+ impl-отчёт). UI-разводка пунктов меню («Выше»/«Ниже»/«Сбросить поправку») находится за пределами зоны T013 (`task-matrix-view.ts`, `task-card.ts`, `panel.ts`) и не реализована/не трогалась — функции `calculateBoost`/`writeBoost`/`resetBoost` готовы к вызову из вида. Лишнего вне зоны владения не Made.

## Дефекты

Не найдено. Все проверки пройдены.

## Human-тест-кейсы

Не требуются: все entregи T013 (чистые расчёты + запись/сброс `boost`) покрыты автоматическими тестами с замоканным obsidian-слоем. UI-интеграция вынесена за пределы T013 и не подлежит приёмке в этой задаче. Файл `human-tests/T013.md` не создаётся.

## Вердикт

`passed` — все пункты DoD выполнены, отклонений нет.
