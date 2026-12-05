> Status: passed

# Отчёт тестирования T003 — Настройки: дефолты, загрузка, миграция

## Что проверялось
Задача `T003` против DoD и спеки §6.3 (`TaskMatrixSettings`, хранение через `loadData`/`saveData`, миграция по `schemaVersion`), ветка `feature/01-task-matrix`.

## Команды и результаты

| Команда | Результат | Детали |
|---|---|---|
| `npm run typecheck` (`tsc --noEmit`) | **passed** | Ошибок нет, выход 0 |
| `npm run test:run` (`vitest run`) | **passed** | Test Files: 3 passed (3); Tests: **23 passed (23)**; 0 failed |
| `npm run lint` (`eslint .`) | **passed** | Предупреждений/ошибок нет, выход 0 |

Покрытие `tests/unit/settings.test.ts` (23 теста всего, из них 19 базовых + 4 краевых, добавленных при верификации):
- дефолты при пустых/необъектных/`null`/`undefined` данных (`settings — loadDefaults`)
- частичный объект дополняется из `DEFAULT_SETTINGS`, вложенные `scoring`/`view` сливаются по ключам (`settings — partial merge`)
- миграция: отсутствующая/старая `schemaVersion` → подставляются дефолты недостающих полей, пользовательские поля не теряются (`settings — migration`)
- неизвестные поля отбрасываются и не ломают загрузку, в том числе внутри известных вложенных объектов (`settings — unknown fields`, edge case)
- массивы (`priorities`, `efforts`…) заменяются целиком, не сливаются с дефолтами (edge case)
- `loadSettings` не мутирует `DEFAULT_SETTINGS` и исходные сохранённые данные (edge case)
- `saveSettings` пишет через `saveData`; цикл `saveSettings → loadSettings` сохраняет значения (`settings — save`, edge case)

## Сверка со спекой (converge)
`src/data/settings.ts` реализует спеку §6.3 полностью:
- `loadSettings(plugin)` — `loadData()` + глубокое слияние с `DEFAULT_SETTINGS` + принудительный `schemaVersion: 1`.
- `saveSettings(plugin, settings)` — `saveData(settings)`.
- Неизвестные поля отбрасываются (`mergeObjects` итерирует только ключи дефолтов).
- Вложенные объекты (`scoring`, `view`) сливаются рекурсивно по ключам; массивы заменяются целиком.
- Отсутствующие поля дополняются из дефолтов (миграция); дефолтный объект не мутирует.
Расхождений со спекой не выявлено.

## Scope-check
Изменения T003 ограничены зоной владения:
- `src/data/settings.ts` (новый, в owned zone)
- `tests/unit/settings.test.ts` (новый, в owned zone)

Остальные изменения в рабочей директории (`eslint.config.mts`, `package.json`, `tsconfig.json`, `package-lock.json`, `src/i18n/*`, `src/model/*`, `tests/mocks/*`, `vitest.config.ts`) относятся к инфраструктуре тестирования (T001) и не являются частью зоны T003. Лишних изменений вне owned paths не сделано.

## Drift-check
Evergreen-доки, относящиеся к настройкам (§6.3, §7.14), соответствуют фактической реализации; корректировка документа не требуется.

## Дефекты
Не найдено.

## Human-тест-кейсы
Не требуются: тип тестирования по задаче — «Авто»; все критерии приёмки покрыты автотестами.

## Вердикт
Все пункты DoD выполнены: тесты зелёные, `typecheck`/`lint` зелёные, реализация соответствует спеку §6.3, зона изменений не выходит за owned paths.

> Status: passed
