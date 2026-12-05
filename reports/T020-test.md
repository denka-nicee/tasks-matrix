> Status: passed

# T020 — тест-отчёт (производительность, пустые состояния, ошибки)

Дата: 2026-12-05. Независимая верификация задачи
`Docs/taskMatrixDocs/roadmap/01-task-matrix/tasks/T020-perf-empty-errors.md`
против спеки `roadmap/01-task-matrix.md` (§7.12, §7.13, NFR-2, NFR-5, NFR-13).

> Отчёт исполнителя `reports/T020-impl.md` в репозитории отсутствует — проверка выполнена
> напрямую по коду и автотестам (см. «Scope-check»).

## Команды и результат

| Команда | Результат |
|---|---|
| `npm run typecheck` (`tsc --noEmit`) | exit 0, ошибок нет |
| `npm run test:run` (`vitest run`) | exit 0: **29/29 файлов, 339/339 тестов passed, 0 failed** |
| `npm run lint` (`eslint .`) | exit 0: **0 errors, 83 warnings** (baseline-стиль `prefer-create-el`/`sentence-case`/`no-alert`) |

Дополнительный временный замер (файл создан, прогнан, удалён; изменений в репо не оставлено):
рендер 1000 карточек через `renderDashboard` в jsdom — 5 прогонов:
`313.9, 277.2, 237.4, 220.7, 242.5 мс`, **min 220.7 мс, медиана 242.5 мс**.
Это ниже бюджета NFR-2 (≤500 мс десктоп) даже в более медленном jsdom.

## Факты по пунктам проверки

1. **`src/data/cache.ts`** — `ParseCache` попадание только при совпадении `mtime` **и** `size`
   (иначе `undefined`), есть `invalidate`/`clear`/`size`; `createDebouncer` склеивает серию в один
   вызов через `delayMs` (`DEFAULT_DEBOUNCE_MS = 250`); `mapLimit` держит лимит, сохраняет порядок,
   пробрасывает ошибку элемента. Покрыто `tests/unit/cache.test.ts` (2+2+3 теста) — passed.
2. **`src/data/scan.ts`** — тело читается только у `type: list` (`files.filter(raw.type === 'list')`);
   параллелизм через `mapLimit(..., MAX_PARALLEL_READS = 8, ...)`; ошибка чтения → путь в `failed`,
   файл исключается из результата, `console.error` один раз на путь (module-level `reportedReadErrors`).
   Проверено `tests/integration/scan.test.ts` (заметка без тела, список с телом/пунктами) и
   `tests/integration/perf.test.ts` (skip + ровно 1 `console.error`, повторный скан не спамит).
3. **`src/data/task-store.ts`** — кэш через `ParseCache<Task[]>`, дебаунс через `createDebouncer(250)`;
   ошибка разбора файла ловится `try/catch` → `continue` (вид не падает, `console.error` один раз на путь).
   `tests/integration/store.test.ts` переведён на API `ParseCache`: проверяет `cache.size`,
   `cache.get(path, mtime, size)` (hit/miss по mtime и по size), инвалидацию по изменению `mtime`,
   `invalidateFile`/`invalidateAll`, дебаунс 250 мс (249 — нет, 250 — один вызов; серия в окне → один).
   Намерение (mtime/size-инвалидация + invalidateFile/invalidateAll) сохранено — passed.
4. **`src/view/empty-state.ts` + `src/view/render.ts`** — нет корня → заголовок + две подсказки, кнопки
   «+» внутри блока пустого состояния нет; нет задач → подсказка + рабочая «+» (`onAdd` из
   `panelActions`, клик вызывает создание). Старые тексты подсказок сохранены (ключи
   `view.empty.title` / `view.empty.hint` / `view.empty.no-root` / `view.empty.no-root-hint`).
   Проверено `tests/integration/perf.test.ts` (нет корня → нет `.task-matrix-empty .task-matrix-button-add`;
   нет задач → кнопка с `aria-label="+"`, клик → `onAdd` 1 раз) — passed.
5. **`src/ui/description.ts`** — `summarizeBody` снимает frontmatter, берёт первый непустой абзац,
   пропускает строки-заголовки `#`, схлопывает пробелы, обрезает до `maxLength` с `…`; `load` кэширует
   по `file.stat.mtime`, дедуплицирует параллельные чтения (`pending`), `invalidate` сбрасывает файл.
   Подключено: `task-card.ts` вешает `mouseenter`/`focus` на заголовок → `CardActions.onHover`;
   `task-matrix-view.ts#loadDescription` грузит описание и ставит `card.title`.
   Проверено временным тестом (удалён): frontmatter/абзац/обрезка, кэш по mtime (2-е чтение — без I/O),
   дедуп параллельных `load` — passed.
6. **`tests/integration/perf.test.ts`** — 1000 карточек за один проход (ровно 1000, `elapsed < 2000` в jsdom);
   повторный рендер заменяет (50 → 10, не накапливает); битые `due`/`priority`/`effort`/`energy`
   показываются как есть; ошибка чтения списка → skip + 1 `console.error` (повторный скан — без новых).
   Все 4 describe — passed.
7. **Замер 1000 карточек** — см. таблицу: медиана 242.5 мс в jsdom. Реальные десктоп/мобильный бюджеты
   NFR-2 — ручная проверка (TC-1…TC-3 в `human-tests/T020.md`).

## Дефекты

Блокирующих дефектов не найдено. Пункты DoD, проверяемые авто, выполнены.

## Наблюдения (не блокируют)

1. **Кнопка «+» панели инструментов отображается и при пустом `tasksRoot`.** Блок пустого состояния
   «нет корня» кнопки «+» не содержит (как требует §7.13 и тест), но `renderPanel` всегда рисует «+».
   Клик без корня уходит в форму создания. Спека не запрещает «+» в панели, поэтому не дефект;
   отметить, если UX требует скрывать её без корня.
2. **Нет постоянного авто-теста для `src/ui/description.ts`.** DoD #1 требует тестов только
   «кэш/дебаунс/пустые состояния»; поведение описания (frontmatter/абзац/обрезка/кэш по mtime/дедуп)
   проверено временным тестом и работает. Рекомендация: добавить `tests/unit/description.test.ts`.
3. **`scanVault` перечитывает тела файлов-списков при каждом `buildTasks`.** `ParseCache` экономит
   разбор, но не I/O: тела списков читаются заново на каждый рендер. Для типичного числа списков
   незаметно; при тысячах файлов-списков — потенциальный риск NFR-2.
4. **Module-level `reportedReadErrors` / `reportedParseErrors` не очищаются.** Если файл стал читаемым,
   а затем снова сломался, повторного `console.error` не будет (соответствует «без спама», но
   диагностика после починки/повторной поломки теряется).
5. `src/view/empty-state.ts` даёт 1 lint-warning (`prefer-create-el`), как и остальной проект.

## Converge / Drift-check

- **§7.12**: кэш `path → {mtime, size, tasks}` — да; frontmatter из `metadataCache`, тела заметок
  лениво (при скане `body` у заметок `undefined`, читаются только `type: list`; описание — по
  наведению/фокусу с кэшем); дебаунс 250 мс; параллельные чтения ограничены (8); рендер через
  `DocumentFragment`. Постраничная отрисовка при >500 карточек не нужна: замер укладывается в бюджет.
- **§7.13**: нет корня → пустой вид + подсказка; нет задач → пустое состояние с «+»; битая дата/
  неизвестное значение — как есть; ошибка чтения → пропуск + `console.error` без спама. Всё присутствует.
- **NFR-2**: авто-замер рендера 1000 карточек — 242.5 мс (jsdom); реальное устройство — TC-1…TC-3.
- **NFR-5**: битые значения показываются дословно, без падения — подтверждено тестом.
- **NFR-13**: в спеке NFR определены только NFR-1…NFR-10; **NFR-13 не существует**. Задача/промт
  ссылаются на несуществующий пункт (drift документации). Фактически требуемое поведение покрыто
  §7.13 и NFR-5; на реализацию не влияет. Рекомендация: поправить ссылку в задаче на §7.13/NFR-5.

## Scope-check

- Файлы задачи на месте: `src/view/empty-state.ts`, `src/ui/description.ts`, `src/data/cache.ts`,
  `tests/integration/perf.test.ts`, `tests/unit/cache.test.ts`.
- Сопутствующие правки в пределах контракта: `src/data/scan.ts`, `src/data/task-store.ts`,
  `src/view/render.ts`, `src/ui/task-card.ts`, `src/view/task-matrix-view.ts`,
  `tests/integration/store.test.ts`. Лишних фич в этих файлах не обнаружено.
- Атрибутировать diff по задачам невозможно: все исходники/тесты — untracked (`git status`), в репозитории
  только 2 scaffold-коммита. Проверено фактическое содержимое перечисленных файлов, а не diff.
- TODO/заглушек в `src` нет (grep `TODO|FIXME|заглушк|not implemented` — только легитимные
  `placeholder` полей ввода и слово в комментарии i18n).
- `main.js` в `.gitignore`, не закоммичен.

## Регрессии

Полный `vitest run` — 339/339 зелёные (29 файлов), включая store/scan/dashboard/actions/completed-tab/
view-actions/plugin и unit-тесты core/model. Регрессий нет.

## Human-тесты

`human-tests/T020.md`: TC-1…TC-3 — 1000 задач (десктоп открытие/переключения ≤500 мс и действие ≤200 мс;
эмуляция телефона ≤1500 мс), TC-4 — нет корня, TC-5 — нет задач с «+», TC-6 — битые значения,
TC-7 — ошибка чтения без спама, TC-8 — ленивое описание с кэшем, TC-9 — дебаунс 250 мс.

## Итог

**passed** — авто-часть DoD (тесты кэша/дебаунса/пустых состояний, `typecheck`/`test`/`lint`) зелёная,
код соответствует §7.12/§7.13, регрессий нет; замер рендера 1000 карточек — 242.5 мс (jsdom).
Проверка NFR-2 на реальном Obsidian (десктоп/телефон) остаётся за человеком по TC-1…TC-3.
