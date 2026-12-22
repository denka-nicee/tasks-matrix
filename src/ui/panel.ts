/**
 * Панель управления видом (§7.8): режим, группировка, вкладки, создание.
 *
 * Визуально это сегментированные переключатели, а не «просто текст»:
 * активное состояние залито акцентом, у каждого контрола `aria-pressed`.
 * Кнопка создания задачи отделена и подписана.
 */

import { setIcon } from 'obsidian';

import { createDiv, createEl, createSpan } from '../view/render.js';
import type { ViewState } from '../view/state.js';
import { setIconButtonA11y } from './a11y.js';
import { t } from '../i18n/index.js';

const PREFIX = 'task-matrix';

export interface PanelActions {
	/** Матрица (`true`) или список (`false`). */
	onModeChange?: (matrix: boolean) => void;
	/** Группировка по доменам. */
	onGroupingChange?: (grouped: boolean) => void;
	/** Учитывать ручной порядок. */
	onManualOrderChange?: (manual: boolean) => void;
	/** Сбросить все ручные поправки. */
	onResetOrder?: () => void;
	onTab?: (tab: 'active' | 'completed') => void;
	onAdd?: () => void;
	/** Свернуть/развернуть фильтры на узком экране (иконка фильтра). */
	onTogglePanel?: () => void;
}

export interface PanelCounts {
	active: number;
	completed: number;
}

interface SegmentOption {
	label: string;
	active: boolean;
	onClick: () => void;
}

function renderSegmented(
	parent: HTMLElement,
	label: string,
	options: SegmentOption[],
): void {
	const group = createDiv({
		cls: `${PREFIX}-segmented`,
		attr: { role: 'group', 'aria-label': label },
	});
	for (const option of options) {
		const button = createEl('button', {
			cls: `${PREFIX}-segment${option.active ? ` ${PREFIX}-segment--active` : ''}`,
			attr: {
				type: 'button',
				'aria-pressed': String(option.active),
			},
			text: option.label,
		});
		button.addEventListener('click', option.onClick);
		group.appendChild(button);
	}
	parent.appendChild(group);
}

export function renderPanel(
	container: HTMLElement,
	state: ViewState,
	actions: PanelActions = {},
	counts?: PanelCounts,
	expanded = false,
): HTMLElement {
	const panel = createDiv({
		cls: `${PREFIX}-panel${expanded ? ` ${PREFIX}-panel--expanded` : ''}`,
	});

	// На узком экране (CSS @container < 900px) фильтры скрыты за этой
	// кнопкой; на широком — кнопка не показывается.
	const toggle = createEl('button', {
		cls: `${PREFIX}-panel-toggle`,
		attr: { type: 'button' },
	});
	setIcon(toggle, 'filter');
	toggle.appendChild(
		createSpan({ cls: `${PREFIX}-panel-toggle-label`, text: t('panel.button.filters') }),
	);
	const chevron = createSpan({ cls: `${PREFIX}-panel-toggle-chevron` });
	setIcon(chevron, 'chevron-down');
	toggle.appendChild(chevron);
	setIconButtonA11y(toggle, t('panel.button.filters'), { expanded });
	toggle.addEventListener('click', () => actions.onTogglePanel?.());
	panel.appendChild(toggle);

	// Режим: матрица / список.
	renderSegmented(panel, t('panel.mode.label'), [
		{
			label: t('panel.mode.matrix'),
			active: state.showQuadrants,
			onClick: () => actions.onModeChange?.(true),
		},
		{
			label: t('panel.mode.list'),
			active: !state.showQuadrants,
			onClick: () => actions.onModeChange?.(false),
		},
	]);

	// Группировка: плоско / по доменам.
	renderSegmented(panel, t('panel.grouping.label'), [
		{
			label: t('panel.grouping.flat'),
			active: !state.groupByDomain,
			onClick: () => actions.onGroupingChange?.(false),
		},
		{
			label: t('panel.grouping.domain'),
			active: state.groupByDomain,
			onClick: () => actions.onGroupingChange?.(true),
		},
	]);

	// Порядок: авто или ручной (ручной не стирает поправки при выключении).
	renderSegmented(panel, t('panel.order.label'), [
		{
			label: t('panel.order.auto'),
			active: !state.manualOrder,
			onClick: () => actions.onManualOrderChange?.(false),
		},
		{
			label: t('panel.order.manual'),
			active: state.manualOrder,
			onClick: () => actions.onManualOrderChange?.(true),
		},
	]);

	// «Сбросить» присутствует всегда: в авторежиме неактивна, иначе раскладка
	// панели смещается при переключении «Авто»/«Ручной» (P3-4). На мобильных
	// в авторежиме кнопка скрыта (P1-15).
	const reset = createEl('button', {
		cls: `${PREFIX}-button-reset-order`,
		attr: {
			type: 'button',
			'aria-label': t('panel.button.reset-order'),
			...(state.manualOrder ? {} : { 'data-auto-mode': 'true' }),
		},
		text: t('panel.button.reset-order'),
	});
	(reset as HTMLButtonElement).disabled = !state.manualOrder;
	reset.addEventListener('click', () => actions.onResetOrder?.());
	panel.appendChild(reset);

	// Вкладки активные / завершённые: честные кнопки с aria-pressed в группе
	// (без неполного tab-паттерна — нет tabpanel/aria-controls/стрелок, P2-2).
	const tabs = createDiv({
		cls: `${PREFIX}-tabs`,
		attr: { role: 'group', 'aria-label': t('panel.tabs.label') },
	});
	const tabOptions: Array<{ tab: 'active' | 'completed'; label: string; count?: number }> = [
		{ tab: 'active', label: t('view.tab.active'), count: counts?.active },
		{ tab: 'completed', label: t('view.tab.completed'), count: counts?.completed },
	];
	for (const { tab, label, count } of tabOptions) {
		const active = state.activeTab === tab;
		const text = count === undefined ? label : `${label} · ${count}`;
		const button = createEl('button', {
			cls: `${PREFIX}-tab${active ? ` ${PREFIX}-tab--active` : ''}`,
			attr: {
				type: 'button',
				'aria-pressed': String(active),
				'data-tab': tab,
			},
			text,
		});
		button.addEventListener('click', () => actions.onTab?.(tab));
		tabs.appendChild(button);
	}
	panel.appendChild(tabs);

	// Создание задачи — отдельная акцентная кнопка.
	const add = createEl('button', {
		cls: `${PREFIX}-button-add`,
		attr: { type: 'button', 'aria-label': t('panel.button.new-task') },
	});
	add.appendChild(createSpan({ cls: `${PREFIX}-button-add-icon`, text: '+' }));
	add.appendChild(createSpan({ cls: `${PREFIX}-button-add-text`, text: t('panel.button.new-task') }));
	add.addEventListener('click', () => actions.onAdd?.());
	panel.appendChild(add);

	container.appendChild(panel);
	return panel;
}
