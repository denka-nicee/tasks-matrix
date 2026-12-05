> Status: passed

# Отчёт тестирования T002 — Локализация en/ru

## Вердикт
`passed` — все пункты Definition of Done выполнены.

## Проверено (факты)

| DoD пункт | Команда | Результат |
|---|---|---|
| 1. Тест полноты: ключи ru = en | `npm run test:run` (vitest) | 2 файла, 10 тестов — все passed. Тест `i18n completeness` сравнивает `Object.keys(ru)` с `Object.keys(en)`. |
| 2. Нет кириллицы вне `ru.ts` | `npm run test:run` | Тест `no Cyrillic in src sources except src/i18n/ru.ts` passed (сканирует все `.ts` в `src/`, пропускает `ru.ts`, вырезает комментарии). |
| 3. typecheck / test зелёные | `npm run typecheck` | Успешно, ошибок нет. |
| | `npm run test:run` | 10 passed / 10. |
| | `npm run lint` (eslint .) | Чисто, предупреждений/ошибок нет. |
| 4. ru-ключи идентичны en | vitest + converge-проверка | 54 ключа в каждом словаре, наборы идентичны (отсутствующих/лишних нет). |
| 5. Отчёт `reports/T002-test.md` | создан этот файл | Статус `passed` в первой строке. |

## Вывод команд

```
> npm run typecheck
> tsc --noEmit
```
(без вывода — exit 0)

```
> npm run test:run
> vitest run
 Test Files  2 passed (2)
 Tests  10 passed (10)
 Duration  1.75s
```

```
> npm run lint
> eslint .
```
(без вывода — exit 0)

## Converge / drift-check (спека §7.11, §6.5)

- `en.ts` — источник truth, тип `I18nKey` выводится из него (`as const`, `keyof typeof en`).
- `ru.ts` реализует тот же набор ключей (54/54), все значения непустые строки.
- `resolveLocale(getLanguage, setting)`: `ru*` → `ru`, иначе `en`; явно заданная настройка `en`/`ru` переопределяет обнаружение.
- `t(key, params?)` подставляет плейсхолдер `{name}`, отсутствующий ключ возвращает самого себя.
- Все пользовательские строки UI (вид, команды, лента, меню карточки, статусы, настройки, уведомления) presentes в обоих словарях.
- Пользовательские названия задач/доменов не переводятся — вне зоны словарей.
- Дрифта от спеки не выявлено.

## Scope-check (зона владения)

Владеемые пути: `src/i18n/en.ts`, `src/i18n/ru.ts`, `src/i18n/index.ts`, `tests/unit/i18n.test.ts`.

- `src/i18n/` содержит ровно три файла: `en.ts`, `ru.ts`, `index.ts` — лишних нет.
- Тест `tests/unit/i18n.test.ts` покрывает все пункты DoD (полнота, кириллица, подстановка, resolveLocale).
- Изменений вне owned paths не вносилось; регрессий смежных тестов не выявлено (2 тестовых файла, 10 тестов — все зелёные).

## Дефекты
Не найдено.

## Human-тест-кейсы
Не требуются — задача помечена как «Авто», все критерии приёмки проверяются автоматически (`needs-human` не применимо).

## Итог
Вердикт: `passed`. Отчёт: `reports/T002-test.md`.
