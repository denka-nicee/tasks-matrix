# Task Matrix — код

Плагин Obsidian для задач: матрица Эйзенхауэра и список, автоопределение квадранта и автоупорядочивание. Данные — обычные Markdown-файлы хранилища.

Репозиторий кода — эта папка (`tasks-matrix/`). Документация — соседний репозиторий `../Docs/taskMatrixDocs/`.

## Статус

Каркас на официальном шаблоне `obsidian-sample-plugin`; реализация не начата.

## Быстрый старт

```sh
npm install
npm run dev     # сборка main.js в watch-режиме
npm run build   # прод-сборка + tsc
npm run lint    # eslint + eslint-plugin-obsidianmd
```

Для запуска скопируйте `main.js`, `manifest.json`, `styles.css` в
`<vault>/.obsidian/plugins/task-matrix/` отдельного dev-хранилища и включите плагин.

## Структура

```text
tasks-matrix/
├── .gitignore
├── README.md
├── src/
│   ├── main/        # вход плагина, жизненный цикл, регистрация вида и команд
│   ├── model/       # единая модель Task, нормализация заметки и пункта списка
│   ├── data/        # чтение хранилища и безопасная запись в Markdown
│   ├── core/        # квадрант, оценка, веса, порядок, boost
│   ├── view/        # ItemView: матрица, список, вкладка завершённых
│   ├── ui/          # карточки, тулбар, формы, контекстное меню
│   ├── settings/    # настройки, домены, справочники, веса
│   ├── commands/    # команды и «Сделать задачей»
│   └── i18n/        # словари en/ru
└── tests/
    ├── unit/
    └── integration/
```

## Слои

`data` → `model` → `core` → `view`/`ui` → `data` (запись). Локализация (`i18n`) и настройки доступны всем слоям.
