> Status: passed

# T021 — тест-отчёт (публикация)

Дата: 2026-12-05. Независимая верификация задачи
`Docs/taskMatrixDocs/roadmap/01-task-matrix/tasks/T021-publish.md`
против спеки `roadmap/01-task-matrix.md` (NFR-8, §12.2) и
`infrastructure/build-and-release.md`. Тип проверки — ручной (файлы релиза).

> Отчёт исполнителя `reports/T021-impl.md` отсутствует; проверка выполнена напрямую
> по артефактам и `git` (см. «Scope-check»).

## Команды и результат

| Команда | Результат |
|---|---|
| `npm run build` (`tsc -noEmit -skipLibCheck && esbuild production`) | exit 0, ошибок нет |
| `npm run lint` (`eslint .`) | exit 0: **0 errors, 83 warnings** (baseline-стиль `prefer-create-el`/`sentence-case`/`no-alert`, не блокирует) |
| `npm run test:run` (`vitest run`) — регрессия | exit 0: **29/29 файлов, 339/339 тестов passed** |
| `node -e "JSON.parse(...)"` для `manifest.json`, `versions.json`, `package.json` | все три — **валидный JSON** |
| `git ls-files main.js` | пусто (не отслеживается) |
| `git check-ignore -v main.js` | `.gitignore:4:main.js` — игнорируется |

## Факты по пунктам проверки

1. **LICENSE** — MIT. `MIT License`, `Copyright (c) 2026 denka-nicee`. Год совпадает с датой
   проекта (2026), автор — владелец `authorUrl`/`author` из манифеста. `package.json` →
   `"license": "MIT"` (было `0BSD`, изменено). — **OK**
2. **README.md** — на английском. Присутствуют: название (`# Auto Eisenhower Matrix`), описание, установка
   (Manual: `main.js`/`manifest.json`/`styles.css` в `<vault>/.obsidian/plugins/task-matrix/`),
   использование в **обоих форматах** (`type: task` — заметка; `type: list` — пункт списка с
   параметрами), команды (таблица 5 команд), настройки (General/Scoring/Dictionaries/Domains),
   приватность (офлайн, только Obsidian/браузерные API, без сети/телеметрии), разработка
   (`npm install/dev/build/test:run/lint`), структура `src/`, релиз (теги, артефакты, `main.js`
   не коммитится), лицензия (ссылка на `LICENSE`). Устаревших утверждений
   (`not implemented|not started|TODO|WIP|planned|не начат|заглушк`) — **не найдено**. — **OK**
3. **manifest.json** — `id: task-matrix`, `minAppVersion: 1.13.0`, `isDesktopOnly: false`,
   `version: 0.1.0`, валидный JSON. — **OK**
4. **versions.json** — `{"0.1.0": "1.13.0"}`, валидный JSON; согласован с манифестом:
   `manifest.version == package.json.version == 0.1.0`, `versions["0.1.0"] == minAppVersion == 1.13.0`. — **OK**
5. **`.github/workflows/lint.yml`** — `on: push` (branches `**`) и `pull_request` (branches `**`);
   matrix `node-version: [20.x, 22.x, 24.x]`; шаги `npm ci`, `npm run build --if-present`, `npm run lint`. — **OK**
6. **`.github/workflows/release.yml`** — триггер `push: tags: ['*']`; шаги `npm ci` + `npm run build`
   (прод-бандл); `gh release create "$tag" --draft main.js manifest.json styles.css` (styles — при
   наличии файла); также attestation build provenance. Черновик (`--draft`) присутствует. — **OK**
7. **`main.js`** — не отслеживается (`git ls-files main.js` пусто), игнорируется `.gitignore:4`,
   в `git status` как новый файл не появляется. — **OK**
8. **`npm run build` / `npm run lint`** — exit 0 / exit 0 (0 errors, 83 warnings). — **OK**
9. **Сверка с `infrastructure/build-and-release.md`** — расхождений нет: Node 20/22/24, esbuild
   `src/main/index.ts → main.js` (CJS/ES2021), ESLint + `eslint-plugin-obsidianmd`,
   `version-bump.mjs`, `lint.yml` (build+lint на push/PR), `release.yml` (тег → прод-бандл +
   черновик с `main.js`/`manifest.json`/`styles.css`), `main.js` не коммитится,
   `id/minAppVersion/isDesktopOnly` совпадают. — **OK**
10. **Отклонения** — README без русского варианта: спека допускает русское README «дополнительно»,
    его отсутствие не нарушает NFR-8. — **допустимо**

## Дефекты

Блокирующих дефектов не найдено. Все пункты DoD и списка проверки выполнены.

## Наблюдения (не блокируют)

1. **Ветка.** DoD задачи формулирует «зелёные на `main`», но проверка выполнена на
   `feature/01-task-matrix` (по контракту); `main` мержит человек. На результат не влияет.
2. **Атрибуция правок.** `manifest.json`, `versions.json`, `.github/workflows/*` уже корректны в
   scaffold-коммите `4e92730` (в `git status` не изменены); T021 фактически добавила `LICENSE`
   (untracked) и переписала `README.md`, плюс `package.json.license: MIT`. Требования выполнены
   независимо от того, каким коммитом артефакт создан.
3. **`release.yml` attest.** `subject-path` собирается условной подстановкой `styles.css`;
   при отсутствии `styles.css` в списке останется пустая строка — потенциальная ошибка `actions/attest`.
   В текущем репо `styles.css` есть, поэтому путь валиден; на будущее стоит сделать шаг условным
   (`if:`) вместо подстановки пустой строки.
4. **`lint.yml` не запускает `npm test`.** NFR-10 требует зелёный `npm test`, но DoD T021 и
   `build-and-release.md` для `lint.yml` фиксируют только build+lint. Не дефект T021; рекомендация —
   добавить `npm run test:run` в CI отдельной задачей.

## Converge / Drift-check

- **NFR-8** («Манифест, лицензия, английские README/релизы, `main.js` только в релизе»):
  манифест — да; MIT LICENSE — да; README на английском — да; `main.js` не в git, только в
  GitHub-релизе — да. **Converge.**
- **§12 «Риски»**: риски релиза (декларативные настройки 1.13+, отсутствие стилизации `[/]`/`[-]`)
  не противоречат артефактам публикации; `minAppVersion: 1.13.0` соответствует решению о
  декларативных настройках. Расхождений нет.
- **`build-and-release.md`**: совпадает по стеку, командам, релизу и совместимости (см. п.9).
- **Drift**: evergreen-док `build-and-release.md` описывает ровно текущее состояние CI/сборки.
  Расхождений не выявлено.

## Scope-check

- Зона владения по контракту: `README.md`, `LICENSE`, `manifest.json`, `versions.json`,
  `.github/workflows/`, `package.json` (только `license`).
- Фактические изменения T021: `LICENSE` (новый), `README.md` (переписан), `package.json`
  `license: 0BSD → MIT`. `manifest.json`/`versions.json`/`.github/workflows/*` — уже корректны
  с scaffold-коммита, не изменены.
- `package.json` содержит также `test`/`test:run`/`typecheck` и devDeps (`vitest`, `jsdom`, `vite`) —
  это правки предыдущих задач ветки (uncommitted), не T021. Атрибутировать diff по задачам
  невозможно: исходники/тесты untracked, в репозитории 2 scaffold-коммита.
- Лишних файлов вне зоны владения не создано. TODO/заглушек в артефактах нет.

## Регрессии

Полный `vitest run` — 339/339 зелёные (29 файлов). Регрессий нет.

## Human-тесты

`human-tests/T021.md`: TC-1 — пробный тег → черновик GitHub-релиза с `main.js`/`manifest.json`/
`styles.css`; TC-2 — установка плагина из релиза в чистое хранилище; TC-3 — проверка метаданных
перед подачей в каталог `community.obsidian.md`. Это проверки релизного прогона, которые нельзя
выполнить локально; DoD T021 (файлы + зелёные build/lint) закрыт без них.

## Итог

**passed** — все 10 пунктов проверки и оба пункта DoD выполнены: `LICENSE` MIT, README на
английском с полным набором разделов, `manifest.json`/`versions.json` валидны и согласованы,
CI build+lint на Node 20/22/24, tag-based черновик релиза с нужными артефактами, `main.js`
в `.gitignore`; `npm run build`/`npm run lint` — exit 0 (0 errors, 83 warnings), регрессий нет.
