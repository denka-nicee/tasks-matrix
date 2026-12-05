> Status: done

# Отчёт реализации T013 — Boost и перемещение

Реализовано по промту T013 и спеке §7.6, FR-10. Зона владения соблюдена:
только `src/core/boost.ts`, `src/view/reorder.ts`, `tests/unit/boost.test.ts`
плюс этот отчёт. Файлы зон T001–T012 и остальные зоны не трогал.
`main.js` пересобрался локально при проверке, но не коммитится (`.gitignore`);
коммитов не делал.

## Что сделано

**`src/core/boost.ts` (новый)** — чистые детерминированные функции, не импортируют `obsidian` (NFR-9):
- `targetScore(upper, lower)`: середина `(upper.score + lower.score) / 2`; верх — `score(верх) + max(1, |score(верх)| * 0.05)`; низ — `score(низ) - max(1, |score(низ)| * 0.05)`; равенство соседей — `score + 0.01`; без соседей — `0`.
- `computeBoost(target, baseValue, effortFactor, energyFactor)` — `target * effortFactor / energyFactor - baseValue`, округление до 0.01 (`Math.round(... * 100) / 100`).

**`src/view/reorder.ts` (новый)** — ручной порядок §7.6, FR-10, FR-14:
- `calculateBoost(inputs)` — цель из соседей текущей визуальной группы + поправка, без записи.
- `writeBoost(app, task, file, boost)` — заметка: ключ `boost` во frontmatter через `writeNote`/`processFrontMatter`; список: параметр пункта `Boost`/`Поправка` через `writeListItem`/`vault.process` (ищет по `itemId`, иначе по `line`).
- `resetBoost(app, task, file)` — сброс: удаление поля (frontmatter ключ `boost: undefined`; параметр пункта `boost: ''`, т.к. `writeListItem` пропускает `undefined`).
- `boost` — одно глобальное поле, действует во всех режимах.

**`tests/unit/boost.test.ts` (новый)** — тесты DoD: верх/середина/низ, равенство соседей, сброс, округление 0.01, пересчёт после изменения соседей, запись/сброс для заметки и пункта списка (письменный слой замокан через `vi.mock`).

## Изменённые / созданные файлы

- `src/core/boost.ts` (новый)
- `src/view/reorder.ts` (новый)
- `tests/unit/boost.test.ts` (новый)
- `reports/T013-impl.md` (новый, этот отчёт)

Иные файлы не трогал. Зоны T001–T012 и остальные зоны без изменений.

## Команды и результаты

| Команда | Результат |
|---|---|
| `npm run typecheck` (`tsc --noEmit`) | **passed** — ошибок нет, выход 0 |
| `npm run test:run` (`vitest run`) | **passed** — Test Files: 19 passed; Tests: **223 passed**; 0 failed |
| `npm run lint` (`eslint .`) | **passed** — 0 ошибок, 25 предупреждений (все существующие в `src/ui/*`, `src/view/render.ts`, были до T013), выход 0 |
| `npm run build` (`tsc -noEmit -skipLibCheck && esbuild production`) | **passed** — выход 0 |

## Отклонения от задачи

Нет. Реализовано ровно по контракту: `targetScore`, `computeBoost`, запись/сброс `boost` через `writeNote`/`writeListItem`, тесты. UI-разводка («Выше»/«Ниже»/«Сбросить поправку» в меню и карточке) находится за пределами зоны владения T013 (`task-matrix-view.ts`, `task-card.ts`, `panel.ts`) и подключается отдельно — функции `calculateBoost`/`writeBoost`/`resetBoost` готовы к вызову из вида.

## Блокеры

Нет.

> Status: done
