/**
 * Карточка задачи (§7.8, FR-12, FR-14, NFR-7).
 *
 * Компактная строка: чекбокс, название, чипы метаданных, иконки действий.
 * Значения словарей показываются человекочитаемо (`Высокий`, `1 ч`), даты —
 * в формате интерфейса. Действия доступны через меню (кнопка, правый клик,
 * long-press). DOM-only, без `innerHTML`.
 */

import { createEl } from '../view/render.js';
import type { Task } from '../model/types.js';
import { t, getLocale, type I18nKey } from '../i18n/index.js';
import { formatDate, parseDate } from '../core/dates.js';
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

/** Перевод известного id словаря; неизвестный id показывается как есть. */
function dictionaryLabel(prefix: 'priority' | 'energy', id: string): string {
	const key = `value.${prefix}.${id}` as I18nKey;
	const translated = t(key);
	return translated === key ? id : translated;
}

function effortLabel(id: string): string {
	const key = `effort.${id}` as I18nKey;
	const translated = t(key);
	return translated === key ? id : translated;
}

function dueLabel(due: string): string {
	return formatDate(parseDate(due) ?? due, getLocale());
}

export function renderTaskCard(
	container: HTMLElement,
	task: Task,
	actions: CardActions = {},
): HTMLElement {
	const { id, displayTitle, source, filePath, line, quadrant, quadrantSource, boost, description, subtasks, status } = task;

	const card = createEl('div', {
		cls: `${PREFIX}-card${status === 'done' || status === 'canceled' ? ` ${PREFIX}-card--done` : ''}`,
		attr: {
			'data-id': id,
			'data-source': source,
			'data-quadrant': quadrant,
			'data-status': status,
		},
	});

	// Чекбокс: визуально 18 px, область нажатия — 44 px через обёртку.
	const checkboxWrap = createEl('label', { cls: `${PREFIX}-checkbox-wrap` });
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

	const titleLink = createEl('a', {
		cls: `${PREFIX}-title`,
		attr: {
			href: task.linkPath ?? task.filePath,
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

	// Метаданные — чипы, только заданные поля.
	const meta = createEl('div', { cls: `${PREFIX}-meta` });
	const chip = (text: string, title: string, extraClass = ''): void => {
		meta.appendChild(
			createEl('span', {
				cls: `${PREFIX}-chip${extraClass ? ` ${extraClass}` : ''}`,
				attr: { title },
				text,
			}),
		);
	};

	if (task.domain) {
		chip(task.domain, `${t('card.domain')}: ${task.domain}`, `${PREFIX}-chip--domain`);
	}
	if (task.priority) {
		chip(
			dictionaryLabel('priority', task.priority),
			`${t('card.meta.priority')}: ${dictionaryLabel('priority', task.priority)}`,
			`${PREFIX}-chip--priority`,
		);
	}
	if (task.due) {
		chip(dueLabel(task.due), `${t('card.meta.due')}: ${dueLabel(task.due)}`, `${PREFIX}-chip--due`);
	}
	if (task.effort) {
		chip(effortLabel(task.effort), `${t('card.meta.effort')}: ${effortLabel(task.effort)}`);
	}
	if (task.energy) {
		chip(
			dictionaryLabel('energy', task.energy),
			`${t('card.meta.energy')}: ${dictionaryLabel('energy', task.energy)}`,
		);
	}
	if (subtasks.total > 0) {
		chip(
			`${subtasks.done}/${subtasks.total}`,
			`${t('card.subtasks')}: ${subtasks.done}/${subtasks.total}`,
			`${PREFIX}-chip--subtasks`,
		);
	}
	if (quadrantSource === 'manual') {
		chip(t('card.manual'), t('card.quadrant.manual'), `${PREFIX}-chip--manual`);
	}
	if (boost != null && boost !== 0) {
		chip(`↑${Math.round(boost * 100) / 100}`, `boost: ${boost}`, `${PREFIX}-chip--boost`);
	}
	body.appendChild(meta);

	card.appendChild(body);

	// Действия — иконки справа, чтобы не занимать место в тексте.
	const actionsRow = createEl('div', { cls: `${PREFIX}-card-actions` });

	const sourceButton = createEl('button', {
		cls: `${PREFIX}-icon-button`,
		attr: {
			type: 'button',
			'data-action': 'open-source',
			'data-file': filePath,
			...(line !== undefined ? { 'data-line': String(line) } : {}),
		},
		text: '↗',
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
		cls: `${PREFIX}-icon-button`,
		attr: { type: 'button', 'data-action': 'menu' },
		text: '⋯',
	});
	setIconButtonA11y(menuButton, t('card.button.menu'), { hasPopup: 'menu' });
	if (actions.onMenu) {
		menuButton.addEventListener('click', (event) => {
			event.stopPropagation();
			actions.onMenu!(task, menuButton);
		});
	} else {
		(menuButton as HTMLButtonElement).disabled = true;
		menuButton.setAttribute('aria-disabled', 'true');
	}
	actionsRow.appendChild(menuButton);

	card.appendChild(actionsRow);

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
