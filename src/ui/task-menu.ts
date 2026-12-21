/**
 * Контекстное меню карточки задачи (§7.8, FR-14).
 * Собирается через `createEl`/`setText` без `innerHTML`.
 *
 * Пункты: открыть, источник, изменить, приоритет (селект из словаря),
 * квадрант (селект q1..q4 + «Авто»), выше/ниже, сброс boost,
 * статус (todo↔done чекбоксом, doing/canceled пунктами), вернуть автоматику.
 * Все действия отдаются вызывающей стороне через колбэки; слой записи
 * (writeNote/writeListItem/writeBoost/resetBoost) вызывается потребителем,
 * поэтому здесь нет импорта `obsidian` и нет дублирования логики записи.
 */

import { createDiv, createEl, createSpan } from '../view/render.js';
import type { Task, PriorityDef, Quadrant, Status } from '../model/types.js';
import { t, type I18nKey } from '../i18n/index.js';

const PREFIX = 'task-matrix';

export interface TaskMenuActions {
	onOpenLink?: (task: Task) => void | Promise<void>;
	onOpenSource?: (task: Task) => void | Promise<void>;
	onEdit?: (task: Task) => void | Promise<void>;
	onSetPriority?: (task: Task, priority: string) => void | Promise<void>;
	onSetQuadrant?: (task: Task, quadrant: Quadrant | 'auto') => void | Promise<void>;
	onMoveUp?: (task: Task) => void | Promise<void>;
	onMoveDown?: (task: Task) => void | Promise<void>;
	onResetBoost?: (task: Task) => void | Promise<void>;
	onToggleStatus?: (task: Task) => void | Promise<void>;
	onSetStatus?: (task: Task, status: Status) => void | Promise<void>;
	onReturnAuto?: (task: Task) => void | Promise<void>;
}

export function renderTaskMenu(
	container: HTMLElement,
	task: Task,
	priorities: PriorityDef[],
	actions: TaskMenuActions = {},
): HTMLElement {
	// Немодальный поповер (P2-5): role=menu не подходит — внутри есть <select>.
	const menu = createDiv({
		cls: `${PREFIX}-menu`,
		attr: { role: 'dialog', 'aria-label': t('card.button.menu') },
	});

	/** Кнопка пункта меню с данными действия. */
	const item = (actionKey: keyof TaskMenuActions, labelKey: I18nKey): void => {
		const btn = createEl('button', {
			cls: `${PREFIX}-menu-item`,
			attr: { 'data-action': actionKey, type: 'button' },
			text: t(labelKey),
		});
		btn.addEventListener('click', () => {
			const handler = actions[actionKey] as ((task: Task) => void | Promise<void>) | undefined;
			void handler?.(task);
		});
		menu.appendChild(btn);
	};

	const separator = (): void => {
		menu.appendChild(createDiv({ cls: `${PREFIX}-menu-separator` }));
	};

	// --- Открыть / Источник / Изменить ---
	item('onOpenLink', 'menu.open');
	item('onOpenSource', 'menu.source');
	item('onEdit', 'menu.edit');

	separator();

	// --- Приоритет (селект из словаря) ---
	const priorityField = createDiv({ cls: `${PREFIX}-menu-field` });
	const priorityLabel = createSpan({
		cls: `${PREFIX}-menu-field-label`,
		text: t('menu.priority'),
	});
	const prioritySelect = createEl('select', {
		cls: `${PREFIX}-menu-field-select`,
		attr: { 'data-action': 'set-priority' },
	}) as HTMLSelectElement;
	const noneOption = createEl('option', { attr: { value: '' }, text: '—' }) as HTMLOptionElement;
	prioritySelect.appendChild(noneOption);
	for (const def of priorities) {
		const key = `value.priority.${def.id}` as I18nKey;
		const translated = t(key);
		const option = createEl('option', {
			attr: { value: def.id },
			text: def.label ?? (translated === key ? def.id : translated),
		}) as HTMLOptionElement;
		if (def.id === task.priority) {
			option.selected = true;
		}
		prioritySelect.appendChild(option);
	}
	prioritySelect.addEventListener('change', () => {
		void actions.onSetPriority?.(task, prioritySelect.value);
	});
	priorityField.appendChild(priorityLabel);
	priorityField.appendChild(prioritySelect);
	menu.appendChild(priorityField);

	// --- Квадрант (селект q1..q4 + «Авто») ---
	const quadrantField = createDiv({ cls: `${PREFIX}-menu-field` });
	const quadrantLabel = createSpan({
		cls: `${PREFIX}-menu-field-label`,
		text: t('menu.quadrant'),
	});
	const quadrantSelect = createEl('select', {
		cls: `${PREFIX}-menu-field-select`,
		attr: { 'data-action': 'set-quadrant' },
	}) as HTMLSelectElement;
	const quadrantOptions: Array<{ value: Quadrant | 'auto'; labelKey: I18nKey }> = [
		{ value: 'auto', labelKey: 'card.quadrant.auto' },
		{ value: 'q1', labelKey: 'card.quadrant.q1' },
		{ value: 'q2', labelKey: 'card.quadrant.q2' },
		{ value: 'q3', labelKey: 'card.quadrant.q3' },
		{ value: 'q4', labelKey: 'card.quadrant.q4' },
	];
	for (const { value, labelKey } of quadrantOptions) {
		const option = createEl('option', { attr: { value }, text: t(labelKey) }) as HTMLOptionElement;
		const selected = value === 'auto'
			? task.quadrantSource === 'auto'
			: task.manualQuadrant === value;
		if (selected) {
			option.selected = true;
		}
		quadrantSelect.appendChild(option);
	}
	quadrantSelect.addEventListener('change', () => {
		void actions.onSetQuadrant?.(task, quadrantSelect.value as Quadrant | 'auto');
	});
	quadrantField.appendChild(quadrantLabel);
	quadrantField.appendChild(quadrantSelect);
	menu.appendChild(quadrantField);

	separator();

	// --- Выше / Ниже ---
	item('onMoveUp', 'menu.move-up');
	item('onMoveDown', 'menu.move-down');

	// --- Сброс boost ---
	item('onResetBoost', 'menu.reset-boost');

	separator();

	// --- Статус: три явных кнопки-сегмента ---
	const statusField = createDiv({ cls: `${PREFIX}-menu-field` });
	const statusLabel = createSpan({
		cls: `${PREFIX}-menu-field-label`,
		text: t('menu.status'),
	});
	statusField.appendChild(statusLabel);

	const statusRow = createDiv({
		cls: `${PREFIX}-menu-status`,
		attr: { role: 'group', 'aria-label': t('menu.status') },
	});
	const statusOptions: Array<{ value: Status; labelKey: I18nKey }> = [
		{ value: 'todo', labelKey: 'status.todo' },
		{ value: 'done', labelKey: 'status.done' },
		{ value: 'doing', labelKey: 'status.doing' },
		{ value: 'canceled', labelKey: 'status.canceled' },
	];
	for (const { value, labelKey } of statusOptions) {
		const active = task.status === value;
		const button = createEl('button', {
			cls: `${PREFIX}-menu-status-btn${active ? ` ${PREFIX}-menu-status-btn--active` : ''}`,
			attr: {
				type: 'button',
				'aria-pressed': String(active),
				'data-action': `set-status-${value}`,
			},
			text: t(labelKey),
		});
		button.addEventListener('click', () => {
			void actions.onSetStatus?.(task, value);
		});
		statusRow.appendChild(button);
	}
	statusField.appendChild(statusRow);
	menu.appendChild(statusField);

	separator();

	// --- Вернуть автоматический квадрант ---
	item('onReturnAuto', 'menu.return-auto');

	container.appendChild(menu);
	return menu;
}
