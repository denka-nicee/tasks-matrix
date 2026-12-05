> Status: done

# Отчёт реализации T008 — Домены, наследование, скоринг, сортировка, сборка

Реализовано по промту T008 и спеке §7.2, §7.3, §7.5, §7.7, FR-4…FR-9.

## Что сделанo

**`src/core/domain.ts` (новый)** — чистые функции над путями и frontmatter `_domain.md` (§7.2, FR-4, FR-5):

- `parseDomainFrontmatter(frontmatter, domainId)` — разбирает `label`, `icon`, `weight`, `subdomains[]`, `defaults` в `DomainDef` (§6.2); нечисловой вес → 0, невалидные записи поддоменов пропускаются, в `defaults` остаются только строки, отсутствующий файл — дефолты (label = id, вес 0).
- `domainIdOfPath` / `subdomainIdOfPath` — первый и второй сегменты путиrelative корня.
- `subdomainWeight(domain, subdomainId)` — неизвестный поддомен — вес 0.
- `defaultDomain(id)`, `sortDomains(domains)` — порядок: вес убыв., затем label.

**`src/core/inheritance.ts` (новый)** — наследование параметров (§7.3, FR-6):

- `inheritNote(frontmatter, defaults)` — frontmatter > `defaults` домена > встроенные (`status: todo`, `boost: 0`, остальные не заданы).
- `inheritListItem(item, fileFrontmatter, defaults)` — параметр пункта > frontmatter списка > `defaults` > встроенные.
- Невалидный статус → `todo`, нечисловой boost пропускается, возвращается `InheritedParams` (status, priority, due, effort, energy, completed, boost).

**`src/core/scoring.ts` (новый)** — детерминированная формула §7.5 (FR-8):

- `score = (baseValue + boost) / effortFactor * energyFactor`, `baseValue = priorityWeight*P + urgencyWeight*U + Wd + Ws + Wl`.
- `P` из словаря приоритетов (high 20 / medium 12 / low 5 / нет 0), `U` через `urgencyScore` из `quadrant.ts` (0..20, деlegate §7.5).
- `effortFactor = max(0.083, effortHours) ^ effortExponent`; отсутствующий effort → 0.083 ч.
- `energyFactor = 1 + strength * signal`, сигнал `(value-0.5)*2` (preferHigh), инвертирован для preferLow; отсутствующая энергия → 0.5 (нейтрально).
- При `effortExponent = 0` и `energyStrength = 0` формула = `baseValue + boost`.
- Экспортированы `priorityScore`, `effortHoursOf`, `energyValueOf`, `effortFactor`, `energyFactor`, `scoreTask` — для(unit-)тестирования.

**`src/core/sort.ts` (новый)** — сортировка §7.7 (FR-9):

- `sortActive(tasks, locale, scoreOf)` — score убыв., due возраст. (без срока — в конце), order возраст., `displayTitle` через `localeCompare`.
- `sortCompleted(tasks, locale)` — `completed` убыв. (свежие сверху, без даты — в конце), затем `displayTitle`.
- `splitActiveCompleted(tasks)` — деление на активные/завершённые (`done`/`canceled`) без изменения порядка.
- Модель `Task` не содержит `score` (§6.1), поэтому оценка подаётся через колбэк `scoreOf`.

**`src/data/task-store.ts` (новый)** — `TaskStore` (слой `src/data` может импортировать `obsidian`):

- `buildTasks(app, settings): Promise<Task[]>` — `scanVault` → обогащение доменами/поддоменами → наследование → квадрант (§7.4 через `quadrant.ts`) → оценка (§7.5) → сортировка (§7.7). `_domain.md` не становится задачей. Результат: активные (сортировка §7.7), затем завершённые (сортировка §7.7).
- Кэш `path → {mtime, size, tasks}` (§7.12): файлы с совпадающим `stat` не разбираются повторно.
- `invalidateFile(path)`, `invalidateAll()` — инвалидация при записи/событиях (§7.9 п.6, §7.12).
- `observe(app)` — обработчики `change`/`delete`/`rename` vault и `change` metadataCache с дебаунсом 250 мс (§7.12, FR-22); `onUpdate(listener)` — хук перерисовки вида (возвращает отписку).

**Тесты (новые):**

- `tests/unit/domain.test.ts` — парсинг `_domain.md`, дефолты, веса, пути, неизвестный поддомен, порядок доменов.
- `tests/unit/inheritance.test.ts` — цепочки приоритетов для заметки и пункта, встроенные значения, невалидные данные.
- `tests/unit/scoring.test.ts` — словари, urgency, веса, effort, energy, полная формула, буст, детерминизм.
- `tests/unit/sort.test.ts` — все критерии активных/завершённых, пустые значения, `splitActiveCompleted`.
- `tests/integration/store.test.ts` — мок-Vault: домены/поддомены, наследование, группы активных/завершённых, порядок по оценке, кэш (mtime/size), `invalidateFile`/`invalidateAll`, дебаунс 250 мс с fake-таймерами.

## Изменённые / созданные файлы

- `src/core/domain.ts` (новый)
- `src/core/inheritance.ts` (новый)
- `src/core/scoring.ts` (новый)
- `src/core/sort.ts` (новый)
- `src/data/task-store.ts` (новый)
- `tests/unit/domain.test.ts` (новый)
- `tests/unit/inheritance.test.ts` (новый)
- `tests/unit/scoring.test.ts` (новый)
- `tests/unit/sort.test.ts` (новый)
- `tests/integration/store.test.ts` (новый)
- `reports/T008-impl.md` (новый, этот отчёт)

Иные файлы не трогал. `main.js` не коммитил (только локальная пересборка при проверке). Вне зоны владения T008 (T001–T007) изменений нет.

## Команды и результаты

| Команда | Результат |
|---|---|
| `npm run typecheck` (`tsc --noEmit`) | **passed** — ошибок нет, выход 0 |
| `npm run test:run` (`vitest run`) | **passed** — Test Files: 13 passed (13); Tests: **164 passed (164)**; 0 failed |
| `npm run lint` (`eslint .`) | **passed** — предупреждений/ошибок нет, выход 0 |
| `npm run build` (`tsc -noEmit -skipLibCheck && esbuild production`) | **passed** — выход 0 |

## Отклонения от задачи

- `score` не добавляется в тип `Task` (спека §6.1 не включает `score`); оценка вычисляется компаратором через замыкание над настройками — поведение соответствует §7.7.
- `quadrant` резолвится отдельно (§7.4), не через `inheritance.ts` (спека выносит квадрант в свое правило).
- Отсутствующий `effort` считается как 0.083 ч (нижняя guarding-граница формулы §7.5), отсутствующая `energy` — как 0.5 (нейтральный множитель), чтобы формула не ломалась на незаданных полях (§7.13).
- Кэш не инвалидируется автоматически при смене настроек/весов домена — вызывающая сторона вызывает `invalidateAll()` (задокументировано в API класса).

## Блокеры

Нет.

> Status: done
