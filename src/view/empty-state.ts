/**
 * Пустые состояния вида (§7.13).
 *
 * - нет корня задач → подсказка, где задать `tasksRoot`;
 * - нет задач → подсказка и кнопка «Новая задача» (создание задачи).
 *
 * Собирается через `createEl` без `innerHTML`; классы `task-matrix-*`.
 */

import { createDiv, createEl } from './render.js';
import { t } from '../i18n/index.js';

const PREFIX = 'task-matrix';

export interface EmptyStateOptions {
	hasRoot: boolean;
	onAdd?: () => void;
}

export function renderEmptyState(
	container: HTMLElement,
	options: EmptyStateOptions,
): HTMLElement {
	const empty = createDiv({ cls: `${PREFIX}-empty` });
	empty.appendChild(createEl('h3', { cls: `${PREFIX}-empty-title`, text: t('view.empty.title') }));

	if (!options.hasRoot) {
		empty.appendChild(createEl('p', { cls: `${PREFIX}-empty-hint`, text: t('view.empty.no-root') }));
		empty.appendChild(
			createEl('p', { cls: `${PREFIX}-empty-hint`, text: t('view.empty.no-root-hint') }),
		);
		container.appendChild(empty);
		return empty;
	}

	empty.appendChild(createEl('p', { cls: `${PREFIX}-empty-hint`, text: t('view.empty.hint') }));
	const add = createEl('button', {
		cls: `${PREFIX}-button-add`,
		attr: {
			type: 'button',
			'aria-label': t('panel.button.new-task'),
			title: t('panel.button.new-task'),
		},
		text: t('panel.button.new-task'),
	});
	add.addEventListener('click', () => options.onAdd?.());
	empty.appendChild(add);

	container.appendChild(empty);
	return empty;
}
