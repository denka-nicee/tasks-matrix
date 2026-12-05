> Status: done

# Отчёт реализации T006 — Парсер заметки-задачи

## Что сделано

Реализован `parseNote` и автотесты по промту T006 и спеке §6.1, §6.4, §7.1, FR-2.

**`src/core/parse-note.ts` (новый)** — чистая функция, без импорта `obsidian`/Node:

- `frontmatter.type === 'list'` → `undefined` (файл-списка, не заметка).
- `title` = `basename` без `.md`; `displayTitle` = `frontmatter.link`, иначе алиас/цель первой `[[target|alias]]` в теле, иначе `title`.
- Поля из frontmatter: `subdomain`, `priority`, `due`, `effort`, `energy`, `status`, `completed`, `quadrant`, `boost`, `link` (`link` → `linkTarget` + `linkPath` через `resolveLink`).
- `description` = всё тело (если передано).
- Прогресс подзадач по всем чекбоксам тела: `total` — все, `done` — только `[xX]`, `[-]` (canceled) в `total` только.
- Возвращает сырую задачу: `id: note:<path>`, `source: 'note'`, `order: 0`, `domain: 'inbox'`, `listWeight: 0`.
- Битые значения: неизвестный `status` → `todo`, невалидный `quadrant` (`q9`, `Q2`) игнорируется (дефолт `q4`/`auto`), нечисловой `boost` игнорируется, нестроковые поля пропускаются, неизвестные ключи игнорируются. Никаких исключений.

**`tests/unit/parse-note.test.ts` (новый)** — 24 теста: классификация `type: list` → undefined, название, ссылка/alias (frontmatter.link, алиас, цель, приоритет), описание, все поля frontmatter, дефолты, прогресс чекбоксов, битые значения.

## Изменённые / созданные файлы

- `src/core/parse-note.ts` (новый)
- `tests/unit/parse-note.test.ts` (новый)
- `reports/T006-impl.md` (новый, этот отчёт)

Иные файлы не трогал. `main.js` не коммитил и не трогал. Вне зоны владения T006 изменений нет.

## Команды и результаты

| Команда | Результат |
|---|---|
| `npm run typecheck` (`tsc --noEmit`) | **passed** — ошибок нет, выход 0 |
| `npm run test:run` (`vitest run`) | **passed** — Test Files: 7 passed (7); Tests: **107 passed (107)**; 0 failed |
| `npm run lint` (`eslint .`) | **passed** — предупреждений/ошибок нет, выход 0 |
| `npm run build` (`tsc -noEmit -skipLibCheck && esbuild production`) | **passed** — выход 0 |

## Отклонения от задачи

- `domain` и `listWeight` не входят во входные данные парсера (§7.2 определяет домен по папке в T007), поэтому парсер ставит нейтральные дефолты `domain: 'inbox'`, `listWeight: 0`; обнаружение переопределит их по пути.
- `quadrant`/`quadrantSource` заполняются из извлечённого `manualQuadrant` (дефолт `q4`/`auto`); авто-квадрант по настройкам (`importantPriorities`, `urgentWithinDays`) выполняется позже, как указано во входных данных — здесь только извлечение.
- `linkTarget`/`linkPath` берутся только из `frontmatter.link` (связанная заметка); ссылка `[[...]]` в теле влияет на `displayTitle`, но не на `linkTarget`, т.к. клик по названию открывает связанную заметку или источник-файл (FR-13).

## Блокеры

Нет.

> Status: done
