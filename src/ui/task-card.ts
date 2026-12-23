/**
 * Карточка задачи (§7.8, FR-12, FR-14, NFR-7).
 *
 * Компактная строка: чекбокс, название, чипы метаданных, иконки действий.
 * Значения словарей показываются человекочитаемо (`Высокий`, `1 ч`), даты —
 * в формате интерфейса. Действия доступны через меню (кнопка, правый клик,
 * long-press). DOM-only, без `innerHTML`.
 */

import { createDiv, createEl, createSpan } from '../view/render.js';
import type { Quadrant, Task } from '../model/types.js';
import { t, getLocale, type I18nKey } from '../i18n/index.js';
import { formatDate, parseDate } from '../core/dates.js';
import { formatEffort } from '../core/effort.js';
import { setIcon } from 'obsidian';
import { bindLongPress, setIconButtonA11y } from './a11y.js';

const PREFIX = 'task-matrix';

export interface CardActions {
	onToggle?: (task: Task) => void;
	onOpenLink?: (task: Task) => void;
	onOpenSource?: (task: Task) => void;
	/** Открыть меню действий задачи (кнопка «Действия», правый клик, long-press). */
	onMenu?: (task: Task, anchor: HTMLElement) => void;
	/** Предпросмотр по Ctrl/Cmd-наведению (§5.4): заметка — штатное превью, пункт списка — поповер. */
	onPreview?: (task: Task, card: HTMLElement, event: MouseEvent) => void;
	/** Drag&drop: id перетаскиваемой задачи и позиция относительно цели. */
	onDropTask?: (draggedId: string, target: Task, before: boolean) => void;
	/** Drag&drop на тело квадранта (матрица): `setQuadrant` + ручной режим (§5.6). */
	onDropQuadrant?: (draggedId: string, quadrant: Quadrant) => void;
	/** Быстрая смена приоритета по клику на чип. */
	onSetPriority?: (task: Task, anchor: HTMLElement) => void;
	/** Словари настроек для подписей чипов (§5.2 п. 2). */
	priorities?: ReadonlyArray<{ id: string; label?: string }>;
	energies?: ReadonlyArray<{ id: string; label?: string }>;
	/** Инлайн-markdown заголовка; вызывается только для строк с разметкой. */
	renderInlineMarkdown?: (markdown: string, el: HTMLElement, sourcePath: string) => void;
}

/** Перевод известного id словаря; неизвестный id показывается как есть. */
function dictionaryLabel(
	prefix: 'priority' | 'energy',
	id: string,
	defs?: ReadonlyArray<{ id: string; label?: string }>,
): string {
	const label = defs?.find((def) => def.id === id)?.label;
	if (label) return label;
	const key = `value.${prefix}.${id}` as I18nKey;
	const translated = t(key);
	return translated === key ? id : translated;
}

/** Признаки инлайн-markdown в заголовке: без разметки заголовок остаётся текстом. */
const INLINE_MARKDOWN_RE = /[*_`~=[\]\\]/;

/** Снимает `<p>`-обёртки и ссылки с отрендеренного инлайн-markdown заголовка. */
export function flattenInlineMarkup(el: HTMLElement): void {
	for (const p of Array.from(el.querySelectorAll('p'))) {
		while (p.firstChild) p.parentNode?.insertBefore(p.firstChild, p);
		p.remove();
	}
	for (const a of Array.from(el.querySelectorAll('a'))) {
		a.replaceWith(...Array.from(a.childNodes));
	}
}

function dueLabel(due: string): string {
	return formatDate(parseDate(due) ?? due, getLocale());
}

export function renderTaskCard(
	container: HTMLElement,
	task: Task,
	actions: CardActions = {},
): HTMLElement {
	const { id, displayTitle, source, filePath, line, quadrant, quadrantSource, boost, subtasks, status } = task;

	// listitem — только внутри role="list" (P2-4); такие контейнеры во всех режимах ставит render.ts.
	const inList = container.closest('[role="list"]') !== null;
	const card = createDiv({
		cls: `${PREFIX}-card${status === 'done' || status === 'canceled' ? ` ${PREFIX}-card--done` : ''}`,
		attr: {
			'data-id': id,
			'data-source': source,
			'data-quadrant': quadrant,
			'data-status': status,
			...(inList ? { role: 'listitem' } : {}),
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

	const body = createDiv({ cls: `${PREFIX}-card-body` });

	const titleLink = createEl('a', {
		cls: `${PREFIX}-title`,
		attr: {
			href: task.linkPath ?? task.filePath,
			...(line !== undefined ? { 'data-line': String(line) } : {}),
		},
	});
	titleLink.setAttribute('data-action', 'open-link');
	titleLink.setAttribute('aria-label', `${t('menu.open')}: ${displayTitle}`);
	if (actions.renderInlineMarkdown && INLINE_MARKDOWN_RE.test(displayTitle)) {
		actions.renderInlineMarkdown(displayTitle, titleLink, filePath);
	} else {
		titleLink.textContent = displayTitle;
	}
	if (actions.onOpenLink) {
		titleLink.addEventListener('click', (event) => {
			event.preventDefault();
			actions.onOpenLink!(task);
		});
	}
	if (actions.onPreview) {
		// Без Ctrl/Cmd — тишина; предпросмотр открывается на движении мыши с
		// зажатой модификацией, получатель сам схлопывает повторные вызовы.
		card.addEventListener('mousemove', (event) => {
			if (!(event.ctrlKey || event.metaKey) || event.buttons !== 0) return;
			actions.onPreview!(task, card, event);
		});
	}
	body.appendChild(titleLink);

	// Метаданные — чипы; у приоритета и энергии есть подпись, чтобы
	// «Высокий» и «Высокая» не путались.
	const meta = createDiv({ cls: `${PREFIX}-meta` });
	const chip = (label: string | undefined, value: string, title: string, extraClass = ''): void => {
		const el = createSpan({
			cls: `${PREFIX}-chip${extraClass ? ` ${extraClass}` : ''}`,
			attr: { title },
		});
		if (label !== undefined) {
			el.appendChild(createSpan({ cls: `${PREFIX}-chip-key`, text: label }));
		}
		el.appendChild(createSpan({ cls: `${PREFIX}-chip-value`, text: value }));
		meta.appendChild(el);
	};

	if (task.domain) {
		chip(undefined, task.domain, `${t('card.domain')}: ${task.domain}`, `${PREFIX}-chip--domain`);
	}
	if (task.priority) {
		const label = dictionaryLabel('priority', task.priority, actions.priorities);
		if (actions.onSetPriority) {
			const button = createEl('button', {
				cls: `${PREFIX}-chip ${PREFIX}-chip--priority ${PREFIX}-chip--clickable`,
				attr: {
					type: 'button',
					'data-action': 'priority',
					title: `${t('card.meta.priority')}: ${label}`,
				},
			});
			button.appendChild(createSpan({ cls: `${PREFIX}-chip-key`, text: t('card.meta.priority') }));
			button.appendChild(createSpan({ cls: `${PREFIX}-chip-value`, text: label }));
			button.addEventListener('click', (event) => {
				event.stopPropagation();
				actions.onSetPriority!(task, button);
			});
			meta.appendChild(button);
		} else {
			chip(
				t('card.meta.priority'),
				label,
				`${t('card.meta.priority')}: ${label}`,
				`${PREFIX}-chip--priority`,
			);
		}
	}
	if (task.due) {
		const label = dueLabel(task.due);
		chip(undefined, label, `${t('card.meta.due')}: ${label}`, `${PREFIX}-chip--due`);
	}
	if (task.effort) {
		const label = formatEffort(task.effort, getLocale());
		chip(undefined, label, `${t('card.meta.effort')}: ${label}`);
	}
	if (task.energy) {
		const label = dictionaryLabel('energy', task.energy, actions.energies);
		chip(
			t('card.meta.energy'),
			label,
			`${t('card.meta.energy')}: ${label}`,
			`${PREFIX}-chip--energy`,
		);
	}
	const invalid = (task as Task & { _invalidParams?: string[] })._invalidParams;
	if (invalid && invalid.length > 0) {
		chip(undefined, '!', `${t('card.invalidParams')}: ${invalid.join(', ')}`, `${PREFIX}-chip--warn`);
	}
	if (subtasks.total > 0) {
		chip(
			undefined,
			`${subtasks.done}/${subtasks.total}`,
			`${t('card.subtasks')}: ${subtasks.done}/${subtasks.total}`,
			`${PREFIX}-chip--subtasks`,
		);
	}
	if (quadrantSource === 'manual') {
		chip(undefined, t('card.manual'), t('card.quadrant.manual'), `${PREFIX}-chip--manual`);
	}
	if (boost != null && boost !== 0) {
		chip(undefined, `↑${Math.round(boost * 100) / 100}`, `boost: ${boost}`, `${PREFIX}-chip--boost`);
	}
	body.appendChild(meta);

	card.appendChild(body);

	// Действия — иконки справа, чтобы не занимать место в тексте.
	const actionsRow = createDiv({ cls: `${PREFIX}-card-actions` });

	const sourceButton = createEl('button', {
		cls: `${PREFIX}-icon-button`,
		attr: {
			type: 'button',
			'data-action': 'open-source',
			'data-file': filePath,
			...(line !== undefined ? { 'data-line': String(line) } : {}),
		},
	});
	setIcon(sourceButton, 'external-link');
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
	});
	setIcon(menuButton, 'more-horizontal');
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

	// Drag&drop на десктопе: порядок вручную, остальные остаются авто.
	if (actions.onDropTask && (status === 'todo' || status === 'doing')) {
		const clearIndicator = (): void => {
			card.classList.remove('task-matrix-card--drop-before');
			card.classList.remove('task-matrix-card--drop-after');
		};
		const dropBefore = (event: DragEvent): boolean => {
			const rect = card.getBoundingClientRect();
			return event.clientY < rect.top + rect.height / 2;
		};

		card.draggable = true;
		card.addEventListener('dragstart', (event) => {
			event.dataTransfer?.setData('application/x-task-matrix', task.id);
			event.dataTransfer?.setData('text/plain', task.id);
			if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
			card.classList.add('task-matrix-card--dragging');
		});
		card.addEventListener('dragend', () => {
			card.classList.remove('task-matrix-card--dragging');
			clearIndicator();
		});
		card.addEventListener('dragover', (event) => {
			event.preventDefault();
			if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
			const before = dropBefore(event);
			card.classList.toggle('task-matrix-card--drop-before', before);
			card.classList.toggle('task-matrix-card--drop-after', !before);
		});
		card.addEventListener('dragleave', clearIndicator);
		card.addEventListener('drop', (event) => {
			event.preventDefault();
			const before = dropBefore(event);
			clearIndicator();
			const draggedId =
				event.dataTransfer?.getData('application/x-task-matrix') ||
				event.dataTransfer?.getData('text/plain');
			if (!draggedId || draggedId === task.id) return;
			actions.onDropTask!(draggedId, task, before);
		});
	}

	container.appendChild(card);
	return card;
}
