/**
 * Вкладка «Завершённые» (§7.8, FR-14).
 *
 * - показывает только задачи со статусом `done`/`canceled`;
 * - группировка по домену (если `state.groupByDomain`);
 * - сортировка: `completed` убыв. (свежие сверху; без даты — в конце),
 *   затем `displayTitle`;
 * - «Вернуть в работу» — статус `todo`, дата завершения очищается
 *   (запись через `writeNote`/`writeListItem, без дублирования логики);
 * - карточки рендерятся через `renderTaskCard` из `task-card.ts`.
 *
 * Слой `src/view` может импортировать `obsidian`.
 */

import { App, TFile } from 'obsidian';

import { createEl } from './render.js';
import type { Task } from '../model/types.js';
import type { ViewState } from './state.js';
import { renderTaskCard } from '../ui/task-card.js';
import { sortCompleted } from '../core/sort.js';
import { writeNote } from '../data/write-note.js';
import { writeListItem } from '../data/write-list.js';
import { getLocale, t } from '../i18n/index.js';

const PREFIX = 'task-matrix';

export interface CompletedTabActions {
	onReturnToWork?: (task: Task) => void | Promise<void>;
	onOpenLink?: (task: Task) => void;
	onOpenSource?: (task: Task) => void;
}

/** Идентификатор пункта списка для записи: `id` приоритетнее, иначе строка `line`. */
function itemIdOrLine(task: Task): string | number | undefined {
	return task.itemId ?? task.line ?? undefined;
}

/** TFile задачи (путь берётся из задачи; конфликт отсутствия файла обрабатывается в writeNote/writeListItem). */
function resolveFile(_app: App, task: Task): TFile {
	const existing = _app.vault.getAbstractFileByPath(task.filePath);
	if (existing instanceof TFile) return existing;
	// Файла нет в хранилище — constructs TFile-like объект, чтобы
	// writeNote/writeListItem сами обнаружили конфликт и показали Notice.
	return { path: task.filePath, basename: task.filePath.split('/').pop() ?? '' } as unknown as TFile;
}

/** Снять статус с завершённого: `todo`, `completed` очищается. */
async function returnToWork(app: App, task: Task): Promise<void> {
	if (task.source === 'list') {
		const idOrLine = itemIdOrLine(task);
		if (idOrLine === undefined) return;
		const file = resolveFile(app, task);
		await writeListItem(app, file, idOrLine, { status: 'todo' });
		return;
	}
	const file = resolveFile(app, task);
	await writeNote(app, file, { status: 'todo' });
}

export function renderCompletedTab(
	container: HTMLElement,
	app: App,
	tasks: Task[],
	state: ViewState,
	actions: CompletedTabActions = {},
): void {
	const completed = tasks.filter(
		(task) => task.status === 'done' || task.status === 'canceled',
	);
	const sorted = sortCompleted(completed, getLocale());

	container.replaceChildren();

	if (sorted.length === 0) {
		const empty = createEl('div', { cls: `${PREFIX}-empty` });
		const title = createEl('h3', {
			cls: `${PREFIX}-empty-title`,
			text: t('view.empty.title'),
		});
		empty.appendChild(title);
		container.appendChild(empty);
		return;
	}

	const renderCard = (target: HTMLElement, task: Task): void => {
		renderTaskCard(target, task, {
			onToggle: (t) => {
				void returnToWork(app, t).then(() => {
					void actions.onReturnToWork?.(t);
				});
			},
			onOpenLink: actions.onOpenLink,
			onOpenSource: actions.onOpenSource,
		});
	};

	if (state.groupByDomain) {
		const byDomain = new Map<string, Task[]>();
		for (const task of sorted) {
			const group = byDomain.get(task.domain) ?? [];
			group.push(task);
			byDomain.set(task.domain, group);
		}
		for (const [domainId, domainTasks] of byDomain) {
			const block = createEl('div', {
				cls: `${PREFIX}-domain-block`,
				attr: { 'data-domain': domainId },
			});
			const title = createEl('h3', {
				cls: `${PREFIX}-domain-title`,
				text: domainId,
			});
			block.appendChild(title);
			const cards = createEl('div', { cls: `${PREFIX}-domain-cards` });
			for (const task of domainTasks) {
				renderCard(cards, task);
			}
			block.appendChild(cards);
			container.appendChild(block);
		}
	} else {
		for (const task of sorted) {
			renderCard(container, task);
		}
	}
}
