> Status: passed

# T019 — тест-отчёт (мобильная раскладка и доступность), попытка 2

Дата: 2026-12-05. Независимая повторная верификация после исправления D1.

## Команды и результат

| Команда | Результат |
|---|---|
| `npm run typecheck` | exit 0, ошибок нет |
| `npm run test:run` | exit 0: **27/27 файлов, 326/326 тестов passed, 0 failed** |
| `npm run lint` | exit 0: **0 errors, 83 warnings** (baseline `prefer-create-el`/`sentence-case`/`no-alert`; новых unused-import нет) |

## Фикс D1 — подтверждён

Дефект: «Выше»/«Ниже» в меню перемещали задачу не туда (для второй задачи «Ниже» уводило наверх, «Выше» не двигало).

Исправление в `src/view/task-matrix-view.ts` (`move()`): соседи для `calculateBoost` считаются по назначению сдвига, крайние случаи кодируются одной непустой стороной `targetScore`:
- «Выше»: `above = group[i-2]`, `below = group[i-1]`; если `above` нет — `upper = group[i-1]` → цель чуть выше первого.
- «Ниже»: `above = group[i+1]`, `below = group[i+2]`; если `below` нет — `lower = group[i+1]` → цель чуть ниже последнего.
- Оба соседа — midpoint между ними.

Проверено автотестами в `tests/integration/view-actions.test.ts` (describe «вид — ручной порядок», 9 тестов в файле):
1. «Ниже» ставит задачу ниже нижнего соседа — passed.
2. «Выше» ставит задачу выше верхнего соседа — passed.
3. **Midpoint на 4 задачах** (high=20, medium=12, low=5, none=0): B вниз → `0 < 12+boost < 5`; C вверх → `12 < 5+boost < 20` — passed.
4. «Сброс boost» удаляет поле — passed.
5. Конфликт (файла нет) — Notice без записи — passed.

Итог: D1 закрыт, все три случая (верх/середина/низ) работают по §7.6/FR-10.

## Регрессии

Полный `vitest run` — 326/326 зелёные, включая:
- статус/приоритет/квадрант/авто (view-actions, actions, completed-tab);
- «Завершённые» (`completed-tab.test.ts`, сортировка, возврат в работу);
- регистрация команд и вида (`plugin.test.ts`: open-dashboard, make-task и пр.);
- a11y-тесты (`tests/unit/a11y.test.ts`).

## Ранее подтверждённые пункты (без изменений)

- `styles.css`: `@media (max-width: 719px)` → одна колонка, карточки 100%, тач-таргеты ≥44 px, только `task-matrix-*`, меню — нижний лист.
- `a11y.ts`: aria-хелперы, Enter/Space, Escape/outside-close, long-press, focus.
- `task-card.ts`: видимая «⋯» с `aria-label`/`aria-haspopup`, contextmenu, long-press; без `onMenu` — `disabled`.
- `task-matrix-view.ts`: меню и запись через `writeNote`/`writeListItem`/`writeBoost`/`resetBoost`, конфликт → Notice без записи, инвалидация + refresh, «+» → `task-form`, «Завершённые» через `completed-tab.ts`.
- `main/index.ts`: команды `make-task`, `open-field-reference`, `insert-properties`, настройки, ribbon.

## Scope-check

- Правка фикса — только `src/view/task-matrix-view.ts` (owned path T019); тесты — `tests/integration/view-actions.test.ts` (разрешённое узкое дополнение).
- Вне разрешённого набора правок не обнаружено. `main.js` в `.gitignore`, не закоммичен.
- `eslint.config.mts`, `package.json`, `package-lock.json`, `tsconfig.json` изменены до T019 (инфраструктура тестов/сборки, фиксировалась в T018).

## Наблюдения (не блокируют)

1. Вкладка «Завершённые»: `renderTaskCard` вызывается без `onMenu` → кнопка «⋯» отрисована, но `disabled`; возврат — чекбоксом. FR-15 выполнен, но кнопка без действия.
2. a11y-семантика: меню без `role="menu"`/`aria-label` при `aria-haspopup="menu"`; `aria-expanded` не обновляется; селекты приоритета/квадранта без label; скрытые toggle-инпуты без видимого фокуса.
3. `styles.css`: дубль `.task-matrix-card`, двойной `border-bottom` у `.task-matrix-tabs` в мобильном блоке.
4. `task-form.ts` использует `innerHTML = ''` (вне зоны T019, долг T016).
5. `npm run lint` зелёный по errors; 83 warnings остаются baseline-стилем проекта.

## Human-тесты

`human-tests/T019.md`: TC-1…TC-6 (раскладка, меню-нижний лист/long-press, все действия, тач-таргеты, клавиатура, screen reader), TC-7 — «Выше/Ниже» теперь ожидаются корректными (D1 исправлен).

## Итог

**passed** — D1 исправлен и покрыт тестами (верх/середина/низ), typecheck/test/lint зелёные, регрессий нет. Ручная проверка на устройстве остаётся по TC-1…TC-7.
