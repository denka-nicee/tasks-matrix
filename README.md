# Auto Eisenhower Matrix

An Obsidian plugin that turns ordinary Markdown files into an Eisenhower matrix and auto-ordered task lists. No databases, no proprietary formats — tasks stay in your vault as plain Markdown.

![Auto Eisenhower Matrix dashboard](assets/dashboard.png)

- **Four views** — matrix or list, with or without domain grouping.
- **Eisenhower quadrants** — Do now / Schedule / Delegate / Eliminate.
- **Automatic quadrant** — derived from priority and due date; manual override per task.
- **Automatic ordering** — priority, urgency, domain weights and effort feed one score; drag a card or use Move up/down to pin a manual order, switch Auto/Manual without losing it, and reset it in one click.
- **Free-form effort** — type `90m`, `2h`, `1.5h`, `1h30m`, `45`, `1:30`; no preset dictionary.
- **Domains are folders** — the first two folder levels under the tasks root define domains and subdomains; `_domain.md` holds weight, icon and defaults.
- **Two task formats** — a note (`type: task`) or a checkbox item in a list file (`type: list`).
- **Safe writes** — only the target field is touched; external edits are detected and never overwritten.
- **Desktop and mobile** — responsive layout, actions available from a menu (button, right click, long press).
- **English and Russian UI** — switchable in settings, without rewriting existing files.

Requires Obsidian **1.13.0** or newer.

Detailed Russian guide: [USER_GUIDE.md](USER_GUIDE.md).

## Installation

### Manual

1. Download `main.js`, `manifest.json` and `styles.css` from the latest release.
2. Put them into `<vault>/.obsidian/plugins/task-matrix-eisenhower/`.
3. Enable **Auto Eisenhower Matrix** in *Settings → Community plugins*.

## Getting started

1. Set **Tasks root folder** in *Settings → Auto Eisenhower Matrix → General* (for example `Tasks`).
2. Create a folder per domain inside it, for example `Tasks/Work`. Domains are just folders; there is no separate domain editor.
3. Add tasks — run **Add task**, press **New task** in the dashboard, or use **Insert list item** in a list file.

New notes created inside the tasks root automatically get the task frontmatter (`type`, `status`, `priority`, `due`, `effort`, `energy`, `subdomain`). Run **Open guide** to write `_Auto Eisenhower Matrix.md` with the full explanation.

### Task as a note

```markdown
---
type: task
priority: high
due: 2026-12-20
effort: 1h
energy: high
status: todo
---

Free-form body. The first paragraph is shown as a tooltip on the card.
```

The domain comes from the folder path: `Tasks/Work/Report.md` belongs to the `Work` domain. Deeper folders are subdomains.

### Task as a list item

```markdown
---
type: list
---

- [ ] Prepare report
    - Priority: high
    - Due: 20.12.2026
    - Effort: 1h
    - Energy: high
```

Parameter names are accepted in English and Russian. The language of a list file is detected from its existing keys, so edits never rewrite existing keys when the UI language changes; new items (form, Insert list item, Enter) use English keys.

## Commands

| Command | What it does |
| --- | --- |
| Open dashboard | Opens or focuses the Auto Eisenhower Matrix view |
| Open completed | Opens the dashboard on the Completed tab |
| Add task | Creates a task note or a list item |
| Insert list item | Inserts a checkbox item with task parameters at the cursor |
| Open guide | Writes `_Auto Eisenhower Matrix.md` with setup, quadrants and formats |
| Make task | Converts the active note into a task and moves it into the tasks root |
| Insert properties | Adds missing task keys to the active file's frontmatter |
| Open field reference | Writes `_Auto Eisenhower Matrix Fields.md` with every supported key |

## Settings

- **General** — tasks root, interface language, default format, default list file.
- **Scoring** — priority and urgency weights, urgency window, effort exponent, energy direction and strength.
- **Dictionaries** — priorities and energies with their scores/values. Effort is free-form minutes/hours.
- **Domains** — domains are folders under the tasks root; `_domain.md` holds weight, icon, subdomains and defaults. There is no separate domains editor in settings.

Every scoring coefficient is configurable. With `energyStrength` at `0` and `effortExponent` at `0`, ordering is priority plus urgency only.

## Privacy

The plugin works entirely offline. It uses only Obsidian and browser APIs — no network requests, no telemetry, no external services. Only files inside the tasks root folder are read.

## Development

```sh
npm install
npm run dev       # watch build of main.js
npm run build     # production build + typecheck
npm run test:run  # unit and integration tests
npm run lint      # eslint + eslint-plugin-obsidianmd
```

Copy `main.js`, `manifest.json` and `styles.css` into `<vault>/.obsidian/plugins/task-matrix-eisenhower/` of a separate development vault.

```
src/
├── main/      # plugin lifecycle, view and command registration
├── model/     # Task model, settings types, defaults
├── data/      # vault scan, parse cache, targeted writes
├── core/      # quadrant, scoring, domains, ordering, boost
├── view/      # ItemView, dashboard render, completed tab, reorder
├── ui/        # cards, panel, menu, forms, a11y helpers, description
├── settings/  # settings tab, settings page, domains page
├── commands/  # commands and "Make task"
├── editor/    # Enter-to-insert list items, parameter value suggestions
└── i18n/      # en/ru dictionaries
```

## Release

Releases are cut from tags. The release workflow attaches `main.js`, `manifest.json` and `styles.css`; `main.js` is never committed.

## License

[MIT](LICENSE)
