# Auto Eisenhower Matrix

An Obsidian plugin that turns ordinary Markdown files into an Eisenhower matrix and auto-ordered task lists. No databases, no proprietary formats — tasks stay in your vault as plain Markdown.

![Auto Eisenhower Matrix dashboard](assets/dashboard.png)

- **Four views** — matrix or list, flat or grouped by domain.
- **Eisenhower quadrants** — Do now / Schedule / Delegate / Eliminate, derived from priority and due date; manual override per task.
- **Automatic ordering** — priority, urgency, domain/subdomain/list weights, effort and energy feed one score; drag a card or use Move up/down to pin a manual order, switch Auto/Manual without losing it, and reset it in one click.
- **Free-form effort** — type `90m`, `2h`, `1.5h`, `1h30m`, `45` (minutes), `1:30`, `2 h`; no preset dictionary.
- **Domains are folders** — the first folder level under the tasks root is a domain, nested folders are subdomains; `_domain.md` holds label, weight, icon, subdomains and defaults.
- **Two task formats** — a note (`type: task`) or a checkbox item in a list file (`type: list`).
- **Search and filters** — full-text search and multi-select filters by priority, domain, energy, due date range and effort range.
- **Completion** — card checkbox writes the completed date, a toast offers Undo, and the Completed tab keeps finished tasks.
- **Safe writes** — only the target field is touched; external edits are detected and never overwritten.
- **Desktop and mobile** — responsive layout, actions available from a menu (button, right click, long press).
- **English and Russian UI** — follows Obsidian's interface language, without rewriting existing files.

Requires Obsidian **1.13.0** or newer.

## Installation

### From Obsidian community plugins

1. Open *Settings → Community plugins → Browse*.
2. Search for **Auto Eisenhower Matrix** and install it.
3. Enable **Auto Eisenhower Matrix** in *Settings → Community plugins*.

### Manual

1. Download `main.js`, `manifest.json` and `styles.css` from the latest release.
2. Put them into `<vault>/.obsidian/plugins/task-matrix-eisenhower/`.
3. Enable **Auto Eisenhower Matrix** in *Settings → Community plugins*.

## Getting started

1. Set **Tasks root folder** in *Settings → Auto Eisenhower Matrix → General* (for example `Tasks`).
2. Create a folder per domain inside it, for example `Tasks/Work`. Domains are just folders; there is no separate domain editor.
3. Add tasks — run **Add task**, press **New task** in the dashboard, or use **Insert list item** in a list file.

New notes created inside the tasks root automatically get the task frontmatter (`type`, `status`, `priority`, `due`, `effort`, `energy`, `subdomain`). New domain folders get `_domain.md` automatically.

Run **Open guide** to write `_Auto Eisenhower Matrix.md` into the tasks root with the full explanation, and **Open field reference** to write `_Auto Eisenhower Matrix Fields.md` with every supported key. The same rules are always available in *Settings → Auto Eisenhower Matrix → Guide*.

### Task as a note

```markdown
---
type: task
priority: high
due: 2026-12-20
effort: 1h
energy: high
status: todo
completed:
quadrant:
boost:
subdomain:
link:
description:
---

Free-form body. The first paragraph is shown as a tooltip on the card; checkbox lines inside the body are subtasks.
```

Supported frontmatter keys: `type`, `priority`, `due` (`YYYY-MM-DD` or `DD.MM.YYYY`), `effort`, `energy`, `status` (`todo | doing | done | canceled`), `completed`, `quadrant` (`q1`–`q4`), `boost`, `subdomain`, `link`, `description`. `depends_on` is reserved and not implemented.

The domain comes from the folder path: `Tasks/Work/Report.md` belongs to the `Work` domain. Nested folders form a subdomain path: `Tasks/Work/Reports/2026/Report.md` has subdomain `Reports/2026`. Files in the tasks root belong to the `inbox` domain.

`_domain.md` (everything is optional):

```yaml
---
label: Work
weight: 2          # domain weight in scoring
icon: briefcase
subdomains:
  - id: reports
    label: Reports
    weight: 1
defaults:          # default values for tasks in this domain
  effort: 1h
---
```

### Task as a list item

```markdown
---
type: list
weight: 1
---

- [ ] Prepare report
    - Priority: high
    - Due: 20.12.2026
    - Effort: 1h
    - Energy: high
    - Description: Quarterly numbers
    - Id: tm-a1b2c3d4
```

- Each top-level checkbox item is a task. Item statuses: `[ ]` to do, `[/]` doing, `[x]` done, `[-]` canceled.
- Parameters are indented `- Key: value` items. Keys are accepted in English and Russian: `Priority`/`Приоритет`, `Due`/`Срок`, `Effort`/`Трудозатраты`, `Energy`/`Энергия`, `Subdomain`/`Поддомен`, `Quadrant`/`Квадрант`, `Completed`/`Завершено`, `Boost`/`Поправка`, `Description`/`Описание`, `Id`/`Идентификатор`, `Depends on`/`Зависит от` (reserved).
- Values use English ids (`high`, `medium`, `low`, …). Russian values in old files remain readable.
- The key language is detected from the file: editing an existing item keeps its file's keys, while new items (form, Insert list item, Enter) use English keys and get an `Id`.
- Pressing Enter at the end of a top-level list item creates the next item with parameters. While typing a parameter, Obsidian suggests allowed values.
- `weight` in the list file frontmatter affects ordering.
- In the New task form, the list file can only be chosen from the selected domain; changing the domain switches the list file, and `+` creates a new list file inside that domain.

## Quadrants

| Quadrant | Meaning |
| --- | --- |
| **Do now** | Important and urgent |
| **Schedule** | Important, not urgent |
| **Delegate** | Urgent, not important |
| **Eliminate** | Not important, not urgent |

- **Important** = priority `high` or `medium`.
- **Urgent** = due within **Urgent within days** (default 3) or overdue.
- Pin a quadrant manually: card menu `⋯` → **Quadrant**. Return to automatic: **Return to auto quadrant**.

## Priority, energy and effort

- **Priority** — dictionary entries (`high`/`medium`/`low` by default) with a score. Change it quickly via the **Priority** chip on the card or the `⋯` menu.
- **Energy** — dictionary entries (`low`/`medium`/`high` by default) with a value from 0 to 1. It affects ordering only when **Energy strength** is above 0.
- **Effort** — free-form minutes/hours: `90m`, `2h`, `1.5h`, `1h30m`, `45` (a bare number is minutes), `1:30`, `2 h`. There is no dictionary; values are converted to hours.

## Ordering

By default tasks are ordered by score:

```
score = (priorityWeight × priority points
       + urgencyWeight × urgency points
       + domain weight + subdomain weight + list weight
       + boost)
       / effort factor × energy factor
```

- Priority points come from the priority dictionary (default 20 / 12 / 5; missing = 0).
- Urgency is 0…20 by days until due within **Urgency horizon days** (overdue = 20, no due = 0).
- Effort factor is `max(0.083, effort hours) ^ effortExponent`; missing effort counts as 5 minutes.
- Energy factor is `1 + energyStrength × signal`, where the signal comes from the energy value and **Energy direction**; missing energy is neutral.
- Ties break by due date, position and title.

Manual order:

- **Drag and drop** (desktop): drag a card onto another one; a gap line shows where it will land. In the **By domain** grouping dragging works only inside the task's domain; in **Flat** view a card can be placed between tasks of another domain (the task's domain folder does not change).
- **Move up / Move down** in the card menu `⋯` works with a keyboard and on mobile.
- **Auto / Manual** on the panel: Auto ignores manual boosts without deleting them; Manual restores your order.
- **Reset** clears all manual boosts.
- Manual order is unavailable while a search or filter is active.

## Search and filters

The dashboard panel has a **Search** field and a **Filter** button with a chevron and a badge showing the number of active conditions.

- **Search** matches every word (AND) as a substring in the task title and description. Case and `ё`/`е` do not matter. `Escape` in the search field clears only the query.
- **Filter** opens a row with: priority, domain, energy (multi-select checkboxes; OR inside one filter), **due** date range and **effort** range in free-form format (both bounds inclusive; a task without a date or parsed effort does not pass an active range).
- Filters combine with AND; search and filters also combine with AND.
- Tab and quadrant counters follow the filter. If nothing matches, the empty state offers **Reset filters**.
- **Reset filters** clears search and all filters. The open filter row stays open after reset.
- Filter state lives only in the open dashboard: switching tabs and view modes or refreshing files keeps it, closing the view starts clean, and it is not saved to settings.
- On a narrow window (sidebar, phone) the panel is compact: the first row is search and Filter, then compact groups Matrix/List, Flat/By domain, Auto/Manual, tabs and New task.

## Completing tasks

- The card checkbox completes the task and writes the completion date (`completed`).
- A toast **Task completed** with an **Undo** button appears for 6 seconds.
- Completed tasks leave the **Active** tab and appear in the **Completed** tab.
- To restore a task, uncheck its checkbox in Completed — the completion date is cleared.

## Commands

| Command | What it does |
| --- | --- |
| Open dashboard | Opens or focuses the Auto Eisenhower Matrix view |
| Open completed | Opens the dashboard on the Completed tab |
| Add task | Opens the task creation form |
| Insert list item | Inserts a checkbox item with task parameters at the cursor |
| Open guide | Writes `_Auto Eisenhower Matrix.md` with the full guide |
| Make task | Converts the active note into a task and moves it into the tasks root |
| Insert properties | Adds missing task keys to the active file's frontmatter |
| Open field reference | Writes `_Auto Eisenhower Matrix Fields.md` with every supported key |

The ribbon button opens the dashboard.

## Settings

- **General** — tasks root, default format (note/list), default list file. Interface language is not selected here: the plugin follows Obsidian's language (*Settings → General → Language*).
- **Scoring** — priority weight, urgency weight, urgent within days, urgency horizon days, effort exponent, energy direction and energy strength. With `energyStrength = 0` and `effortExponent = 0` ordering is priority + urgency + weights + boost only.
- **Dictionaries** — priorities (name and weight) and energies (name and value). Entries auto-sort by weight (energies follow Energy direction); deleting an entry used in tasks asks to reassign automatically or manually; each dictionary has its own **Reset**.
- **Reset** — **Reset all** restores all settings and dictionaries to defaults after confirmation; tasks and notes are not changed.
- **Guide** — opens a page inside settings with all rules from this README, searchable with Obsidian's settings search.
- **Support** — a Donation Alerts link.
- **Domains** are folders under the tasks root; `_domain.md` holds weight, icon, subdomains and defaults. There is no separate domains editor in settings.

## Privacy

The plugin works entirely offline. It uses only Obsidian and browser APIs — no network requests, no telemetry, no external services. Only files inside the tasks root folder are read. The donation button opens an external page only when you click it.

## Support the author

The plugin is free. If it helps you, you can support development on Donation Alerts:

<https://dalink.to/denka_nicee>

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
