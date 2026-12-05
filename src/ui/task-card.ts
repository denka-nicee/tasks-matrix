/**
 * Карточка задачи (§7.8, FR-12, FR-14, NFR-7).
 * DOM-only (createEl/setText), no innerHTML.
 * Все действия — через меню (кнопка «⋯», правый клик, long-press на телефоне).
 */

import { createEl } from '../view/render.js';
import type { Task } from '../model/types.js';
import { t, type I18nKey } from '../i18n/index.js';
import { bindLongPress, setIconButtonA11y } from './a11y.js';

const PREFIX = 'task-matrix';

export interface CardActions {
	onToggle?: (task: Task) => void;
	onOpenLink?: (task: Task) => void;
	onOpenSource?: (task: Task) => void;
	/** Открыть меню действий задачи (кнопка «⋯», правый клик, long-press). */
	onMenu?: (task: Task, anchor: HTMLElement) => void;
	/** Ленивая подгрузка описания при наведении/фокусе (§7.12). */
	onHover?: (task: Task, card: HTMLElement) => void;
}

export function renderTaskCard(
	container: HTMLElement,
	task: Task,
	actions: CardActions = {},
): HTMLElement {
	const {
		id,
		displayTitle,
		source,
		filePath,
		line,
		quadrant,
		quadrantSource,
		boost,
		description,
		subtasks,
		status,
	} = task;

	const card = createEl('div', {
		cls: `${PREFIX}-card`,
		attr: {
			'data-id': id,
			'data-source': source,
			'data-quadrant': quadrant,
			'data-status': status,
		},
	});

	// Чекбокс статуса.
	const checkboxWrap = createEl('div', { cls: `${PREFIX}-checkbox-wrap` });
	const checkbox = createEl('input', {
		cls: `${PREFIX}-checkbox`,
		attr: { type: 'checkbox', 'data-action': 'toggle' },
		checked: status === 'done' || status === 'canceled',
	});
	checkbox.setAttribute('aria-label', `${t('menu.status')}: ${displayTitle}`);
	checkbox.setAttribute('aria-checked', (checkbox as HTMLInputElement).checked ? 'true' : 'false');
	if (actions.onToggle) {
		checkbox.addEventListener('change', () => {
			checkbox.setAttribute('aria-checked', (checkbox as HTMLInputElement).checked ? 'true' : 'false');
			actions.onToggle!(task);
		});
	}
	checkboxWrap.appendChild(checkbox);
	card.appendChild(checkboxWrap);

	const body = createEl('div', { cls: `${PREFIX}-card-body` });

	// Название (ссылка на связанную заметку или источник).
	const linkTarget = task.linkPath ?? task.filePath;
	const titleLink = createEl('a', {
		cls: `${PREFIX}-title`,
		attr: {
			href: linkTarget,
			'data-link': linkTarget,
			...(line !== undefined ? { 'data-line': String(line) } : {}),
			...(description ? { title: description } : {}),
		},
		text: displayTitle,
	});
	titleLink.setAttribute('data-action', 'open-link');
	titleLink.setAttribute('aria-label', `${t('menu.open')}: ${displayTitle}`);
	if (actions.onOpenLink) {
		titleLink.addEventListener('click', (event) => {
			event.preventDefault();
			actions.onOpenLink!(task);
		});
	}
	if (actions.onHover) {
		const request = (): void => actions.onHover!(task, card);
		titleLink.addEventListener('mouseenter', request);
		titleLink.addEventListener('focus', request);
	}
	body.appendChild(titleLink);

	// Метаданные.
	const meta = createEl('div', { cls: `${PREFIX}-meta` });
	const metaItems: Array<{ key: I18nKey; value?: string }> = [
		{ key: 'card.meta.priority', value: task.priority },
		{ key: 'card.meta.due', value: task.due },
		{ key: 'card.meta.effort', value: task.effort },
		{ key: 'card.meta.energy', value: task.energy },
	];
	for (const { key, value } of metaItems) {
		if (!value) continue;
		const item = createEl('span', {
			cls: `${PREFIX}-meta-item`,
			attr: { title: `${t(key)}: ${value}` },
		});
		const label = createEl('span', { cls: `${PREFIX}-meta-label`, text: `${t(key)}: ` });
		const valueEl = createEl('span', { cls: `${PREFIX}-meta-value`, text: value });
		item.appendChild(label);
		item.appendChild(valueEl);
		meta.appendChild(item);
	}
	body.appendChild(meta);

	// Прогресс подзадач.
	if (subtasks.total > 0) {
		const progress = createEl('div', {
			cls: `${PREFIX}-subtasks`,
			attr: { title: `${t('card.subtasks')}: ${subtasks.done}/${subtasks.total}` },
			text: `${subtasks.done}/${subtasks.total}`,
		});
		progress.setAttribute('aria-label', `${t('card.subtasks')}: ${subtasks.done}/${subtasks.total}`);
		body.appendChild(progress);
	}

	// Значки: источник квадранта (авто/ручной) и boost.
	const badges = createEl('div', { cls: `${PREFIX}-badges` });
	const quadrantBadge = createEl('span', {
		cls: `${PREFIX}-badge ${PREFIX}-badge--${quadrantSource}`,
		text: t(`card.quadrant.${quadrantSource}`),
		attr: { title: `${t(`card.quadrant.${quadrantSource}`)}` },
	});
	badges.appendChild(quadrantBadge);
	if (boost != null && boost !== 0) {
		const boostBadge = createEl('span', {
			cls: `${PREFIX}-badge ${PREFIX}-badge--boost`,
			text: t('card.badge.boost'),
			attr: { title: `boost: ${boost}` },
		});
		badges.appendChild(boostBadge);
	}
	body.appendChild(badges);

	// Ряд действий: источник + меню (видимая кнопка нужна для тача и клавиатуры).
	const actionsRow = createEl('div', { cls: `${PREFIX}-card-actions` });

	const sourceButton = createEl('button', {
		cls: `${PREFIX}-button-source`,
		attr: {
			'data-action': 'open-source',
			'data-file': filePath,
			...(line !== undefined ? { 'data-line': String(line) } : {}),
			type: 'button',
		},
		text: t('card.button.source'),
	});
	setIconButtonA11y(sourceButton, t('card.button.source'));
	if (actions.onOpenSource) {
		sourceButton.addEventListener('click', (event) => {
			event.stopPropagation();
			actions.onOpenSource!(task);
		});
	}
	actionsRow.appendChild(sourceButton);

	const menuButton = createEl('button', {
		cls: `${PREFIX}-button-menu`,
		attr: { 'data-action': 'menu', type: 'button' },
		text: '⋯',
	});
	setIconButtonA11y(menuButton, t('card.button.menu'), { hasPopup: 'menu' });
	if (actions.onMenu) {
		menuButton.addEventListener('click', (event) => {
			event.stopPropagation();
			actions.onMenu!(task, card);
		});
	} else {
		(menuButton as HTMLButtonElement).disabled = true;
		menuButton.setAttribute('aria-disabled', 'true');
	}
	actionsRow.appendChild(menuButton);

	body.appendChild(actionsRow);
	card.appendChild(body);

	// Меню также по правому клику и long-press (мобильные устройства).
	if (actions.onMenu) {
		card.addEventListener('contextmenu', (event) => {
			event.preventDefault();
			actions.onMenu!(task, card);
		});
		bindLongPress(card, () => {
			actions.onMenu!(task, card);
		});
	}

	container.appendChild(card);
	return card;
}
