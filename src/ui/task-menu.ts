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

import { createEl } from '../view/render.js';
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
	const menu = createEl('div', { cls: `${PREFIX}-menu` });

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
		menu.appendChild(createEl('div', { cls: `${PREFIX}-menu-separator` }));
	};

	// --- Открыть / Источник / Изменить ---
	item('onOpenLink', 'menu.open');
	item('onOpenSource', 'menu.source');
	item('onEdit', 'menu.edit');

	separator();

	// --- Приоритет (селект из словаря) ---
	const priorityField = createEl('div', { cls: `${PREFIX}-menu-field` });
	const priorityLabel = createEl('span', {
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
	const quadrantField = createEl('div', { cls: `${PREFIX}-menu-field` });
	const quadrantLabel = createEl('span', {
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

	// --- Статус (todo↔done чекбоксом, doing/canceled пунктами) ---
	const statusField = createEl('div', { cls: `${PREFIX}-menu-field` });
	const statusLabel = createEl('span', {
		cls: `${PREFIX}-menu-field-label`,
		text: t('menu.status'),
	});
	statusField.appendChild(statusLabel);

	const checkbox = createEl('input', {
		cls: `${PREFIX}-menu-status-checkbox`,
		attr: {
			type: 'checkbox',
			role: 'checkbox',
			'aria-label': `${t('menu.status')} ${task.displayTitle}`,
			'data-action': 'toggle-status',
		},
		checked: task.status === 'done',
	});
	checkbox.addEventListener('change', () => {
		void actions.onToggleStatus?.(task);
	});
	const statusToggle = createEl('label', { cls: `${PREFIX}-menu-check` });
	statusToggle.appendChild(checkbox);
	statusToggle.appendChild(
		createEl('span', { cls: `${PREFIX}-menu-field-value`, text: t('status.done') }),
	);
	statusField.appendChild(statusToggle);

	if (task.status !== 'doing') {
		const doingBtn = createEl('button', {
			cls: `${PREFIX}-menu-item`,
			attr: { 'data-action': 'set-status-doing', type: 'button' },
			text: t('status.doing'),
		});
		doingBtn.addEventListener('click', () => {
			void actions.onSetStatus?.(task, 'doing');
		});
		statusField.appendChild(doingBtn);
	}
	if (task.status !== 'canceled') {
		const canceledBtn = createEl('button', {
			cls: `${PREFIX}-menu-item`,
			attr: { 'data-action': 'set-status-canceled', type: 'button' },
			text: t('status.canceled'),
		});
		canceledBtn.addEventListener('click', () => {
			void actions.onSetStatus?.(task, 'canceled');
		});
		statusField.appendChild(canceledBtn);
	}
	menu.appendChild(statusField);

	separator();

	// --- Вернуть автоматический квадрант ---
	item('onReturnAuto', 'menu.return-auto');

	container.appendChild(menu);
	return menu;
}
