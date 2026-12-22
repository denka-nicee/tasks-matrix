/**
 * Команда «Открыть инструкцию» (§7.10).
 *
 * Создаёт/перезаписывает `<root>/_Auto Eisenhower Matrix.md`: как заводятся домены,
 * что означают квадранты, как ставить приоритет и трудозатраты, форматы
 * заметки и пункта списка, ручной порядок.
 */

import { TFile } from 'obsidian';
import type { App } from 'obsidian';

import type { TaskMatrixSettings } from '../model/types.js';
import { getLocale } from '../i18n/index.js';

const FILE_NAME = '_Auto Eisenhower Matrix.md';

function normalizeRoot(root: string): string {
	return root.replace(/^\/+|\/+$/g, '');
}

function buildGuide(settings: TaskMatrixSettings): string {
	const ru = getLocale() === 'ru';
	const root = normalizeRoot(settings.tasksRoot) || 'Tasks';
	if (ru) {
		return [
			'# Auto Eisenhower Matrix — инструкция',
			'',
			`Все задачи живут в папке \`${root}\`. Вложенность папок задаёт домены и поддомены.`,
			'',
			'## Домены',
			'',
			`- Домен — папка первого уровня внутри \`${root}\`: например \`${root}/Работа\`.`,
			'- Поддомен — папка второго уровня: `Работа/Отчёты`. Глубже второго уровня поддомены не создаются.',
			'- Настройки домена (вес, иконка, поддомены) — в `_domain.md` внутри папки домена.',
			'- Отдельного экрана «Домены» нет: чтобы добавить домен, создай папку.',
			'',
			'## Квадранты',
			'',
			'- **Сделать сейчас** — важно и срочно.',
			'- **Запланировать** — важно, но не срочно.',
			'- **Делегировать** — срочно, но не важно.',
			'- **Убрать** — не важно и не срочно.',
			'',
			`Важно = приоритет из списка важных (настройки). Срочно = срок не позже чем через ${settings.urgentWithinDays} дн.`,
			'',
			'## Приоритет вручную',
			'',
			'- Клик по чипу «Приоритет» на карточке — быстрый выбор.',
			'- Или меню `⋯` → «Приоритет».',
			'- Квадрант можно закрепить вручную: меню `⋯` → «Квадрант», вернуть — «Вернуть автоматический квадрант».',
			'',
			'## Трудозатраты',
			'',
			'Пиши время как удобно: `90m`, `2h`, `1.5h`, `1h30m`, `45`, `1:30`, `2 ч`.',
			'Словаря нет — любое значение переводится в часы для сортировки.',
			'',
			'## Ручной порядок',
			'',
			'- Перетащи карточку на другую (десктоп) или используй «Выше/Ниже» в меню.',
			'- Переключатель «Авто/Ручной» на панели: «Авто» игнорирует ручные поправки, не удаляя их.',
			'- «Сбросить» удаляет все ручные поправки.',
			'',
			'## Форматы',
			'',
			'Заметка-задача: frontmatter `type: task`, далее `priority`, `due`, `effort`, `energy`, `status`.',
			'',
			'Файл-список: frontmatter `type: list` и пункты:',
			'',
			'```markdown',
			'- [ ] Купить лампу',
			'  - Priority: high',
			'  - Due: 2026-12-20',
			'  - Effort: 30m',
			'```',
			'',
			'Параметры принимаются на английском и русском. Новые значения можно выбирать из подсказок при вводе.',
			'',
		].join('\n');
	}
	return [
		'# Auto Eisenhower Matrix — guide',
		'',
		`All tasks live under \`${root}\`. Folder depth defines domains and subdomains.`,
		'',
		'## Domains',
		'',
		`- A domain is a first-level folder inside \`${root}\`.`,
		'- A subdomain is a second-level folder. Deeper folders do not create subdomains.',
		'- Domain settings (weight, icon, subdomains) live in `_domain.md`.',
		'- There is no Domains settings screen: create a folder to add a domain.',
		'',
		'## Quadrants',
		'',
		'- **Do now** — important and urgent.',
		'- **Schedule** — important, not urgent.',
		'- **Delegate** — urgent, not important.',
		'- **Eliminate** — not important, not urgent.',
		'',
		`Important = priority listed in settings. Urgent = due within ${settings.urgentWithinDays} days.`,
		'',
		'## Manual priority',
		'',
		'- Click the Priority chip on a card for a quick pick.',
		'- Or use the `⋯` menu → Priority.',
		'- Pin a quadrant via `⋯` → Quadrant; reset with “Return to auto quadrant”.',
		'',
		'## Effort',
		'',
		'Type any duration: `90m`, `2h`, `1.5h`, `1h30m`, `45`, `1:30`.',
		'There is no dictionary; values are converted to hours for ordering.',
		'',
		'## Manual order',
		'',
		'- Drag a card onto another one (desktop) or use Move up/down in the menu.',
		'- The Auto/Manual switch on the panel: Auto ignores manual boosts without deleting them.',
		'- Reset clears all manual boosts.',
		'',
		'## Formats',
		'',
		'Task note: frontmatter `type: task`, then `priority`, `due`, `effort`, `energy`, `status`.',
		'',
		'List file: frontmatter `type: list` and checkbox items:',
		'',
		'```markdown',
		'- [ ] Buy a lamp',
		'  - Priority: high',
		'  - Due: 2026-12-20',
		'  - Effort: 30m',
		'```',
		'',
		'Parameters are accepted in English and Russian; values are suggested while typing.',
		'',
	].join('\n');
}

/** Создаёт/перезаписывает файл инструкции в корне задач. */
export async function openGuide(app: App, settings: TaskMatrixSettings): Promise<void> {
	const root = normalizeRoot(settings.tasksRoot);
	const path = root ? `${root}/${FILE_NAME}` : FILE_NAME;
	const content = buildGuide(settings);

	const existing = app.vault.getAbstractFileByPath(path);
	if (existing instanceof TFile) {
		await app.vault.modify(existing, content);
		return;
	}
	await app.vault.create(path, content);
}
