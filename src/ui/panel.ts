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
import {
	EMPTY_FILTER,
	countActiveFilters,
	type FilterState,
} from '../view/filter.js';
import { t } from '../i18n/index.js';

const PREFIX = 'task-matrix';

export interface PanelFilterOption {
	id: string;
	label: string;
}

/** Поиск и фильтры панели (§4, §5.8): состояние, словари и колбэки. */
export interface PanelFilterOptions {
	filter: FilterState;
	priorities?: PanelFilterOption[];
	energies?: PanelFilterOption[];
	domains?: PanelFilterOption[];
	/** Строка фильтров раскрыта (состояние хранит вид, переживает перерисовку). */
	filtersOpen?: boolean;
	onFiltersToggle?: (open: boolean) => void;
	onFilterChange?: (patch: Partial<FilterState>) => void;
	onFilterReset?: () => void;
}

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
	// Те же фильтры §4 можно передать и здесь; пятый аргумент имеет приоритет.
	filter?: FilterState;
	priorities?: PanelFilterOption[];
	energies?: PanelFilterOption[];
	domains?: PanelFilterOption[];
	filtersOpen?: boolean;
	onFiltersToggle?: (open: boolean) => void;
	onFilterChange?: (patch: Partial<FilterState>) => void;
	onFilterReset?: () => void;
}

let panelFilterSeq = 0;

function appendFilterField(
	parent: HTMLElement,
	labelText: string,
	labelFor?: string,
): HTMLElement {
	const field = createDiv({ cls: `${PREFIX}-filter-field` });
	const label = labelFor
		? createEl('label', {
				cls: `${PREFIX}-filter-field-label`,
				text: labelText,
				attr: { for: labelFor },
			})
		: createSpan({ cls: `${PREFIX}-filter-field-label`, text: labelText });
	field.appendChild(label);
	parent.appendChild(field);
	return field;
}

function appendFilterSelect(
	parent: HTMLElement,
	id: string,
	labelText: string,
	options: PanelFilterOption[],
	current: string | null,
	onChange: (value: string | null) => void,
): void {
	const field = appendFilterField(parent, labelText, id);
	const select = createEl('select', {
		cls: `${PREFIX}-filter-select`,
		attr: { id },
	}) as HTMLSelectElement;
	select.appendChild(
		createEl('option', { attr: { value: '' }, text: t('panel.filter.any') }),
	);
	for (const option of options) {
		select.appendChild(
			createEl('option', { attr: { value: option.id }, text: option.label }),
		);
	}
	select.value = current ?? '';
	select.addEventListener('change', () => {
		onChange(select.value === '' ? null : select.value);
	});
	field.appendChild(select);
}

/** Диапазон «от … до …»: даты срока или свободный формат трудозатрат (§5.8 п. 4–5). */
function appendFilterRange(
	parent: HTMLElement,
	uid: string,
	key: string,
	labelText: string,
	type: 'date' | 'text',
	placeholder: { from: string; to: string },
	values: { from: string; to: string },
	onChange: (from: string, to: string) => void,
): void {
	const field = createDiv({ cls: `${PREFIX}-filter-field ${PREFIX}-filter-field--range` });
	field.appendChild(createSpan({ cls: `${PREFIX}-filter-field-label`, text: labelText }));
	const group = createDiv({
		cls: `${PREFIX}-filter-range`,
		attr: { role: 'group', 'aria-label': labelText },
	});
	const from = createEl('input', {
		cls: `${PREFIX}-filter-input`,
		attr: {
			id: `${uid}-filter-${key}-from`,
			type,
			'aria-label': `${labelText}: ${t('panel.filter.from')}`,
			placeholder: placeholder.from,
		},
	}) as HTMLInputElement;
	const to = createEl('input', {
		cls: `${PREFIX}-filter-input`,
		attr: {
			id: `${uid}-filter-${key}-to`,
			type,
			'aria-label': `${labelText}: ${t('panel.filter.to')}`,
			placeholder: placeholder.to,
		},
	}) as HTMLInputElement;
	from.value = values.from;
	to.value = values.to;
	const emit = (): void => onChange(from.value.trim(), to.value.trim());
	from.addEventListener('change', emit);
	to.addEventListener('change', emit);
	group.appendChild(from);
	group.appendChild(to);
	field.appendChild(group);
	parent.appendChild(field);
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
	filterOptions?: PanelFilterOptions,
): HTMLElement {
	const panel = createDiv({ cls: `${PREFIX}-panel` });
	const trailing: HTMLElement[] = [];

	// Поиск и фильтры (§4, §5.8): необязательны, без них панель прежняя.
	const fo: PanelFilterOptions | undefined =
		filterOptions ??
		(actions.filter !== undefined ||
		actions.onFilterChange !== undefined ||
		actions.onFilterReset !== undefined
			? {
					filter: actions.filter ?? EMPTY_FILTER,
					priorities: actions.priorities,
					energies: actions.energies,
					domains: actions.domains,
					filtersOpen: actions.filtersOpen,
					onFiltersToggle: actions.onFiltersToggle,
					onFilterChange: actions.onFilterChange,
					onFilterReset: actions.onFilterReset,
				}
			: undefined);
	if (fo) {
		const filter = fo.filter;
		const onFilterChange = fo.onFilterChange ?? ((): void => undefined);
		const activeCount = countActiveFilters(filter);
		panelFilterSeq += 1;
		const uid = `${PREFIX}-panel-${panelFilterSeq}`;
		const searchId = `${uid}-search`;
		const filtersId = `${uid}-filters`;
		let filtersOpen = fo.filtersOpen ?? false;

		// Строка фильтров: раскрытие хранит вид, переживает перерисовку (§5.8 п. 2).
		const filtersRow = createDiv({
			cls: `${PREFIX}-filters`,
			attr: { id: filtersId, hidden: '' },
		});
		(filtersRow as HTMLDivElement).hidden = !filtersOpen;
		appendFilterSelect(
			filtersRow,
			`${uid}-filter-priority`,
			t('panel.filter.priority'),
			fo.priorities ?? [],
			filter.priority,
			(value) => onFilterChange({ priority: value }),
		);
		appendFilterSelect(
			filtersRow,
			`${uid}-filter-domain`,
			t('panel.filter.domain'),
			fo.domains ?? [],
			filter.domain,
			(value) => onFilterChange({ domain: value }),
		);
		appendFilterRange(
			filtersRow,
			uid,
			'due',
			t('panel.filter.due'),
			'date',
			{ from: '', to: '' },
			{ from: filter.dueFrom ?? '', to: filter.dueTo ?? '' },
			(from, to) => {
				onFilterChange({
					dueFrom: from === '' ? null : from,
					dueTo: to === '' ? null : to,
				});
			},
		);
		appendFilterSelect(
			filtersRow,
			`${uid}-filter-energy`,
			t('panel.filter.energy'),
			fo.energies ?? [],
			filter.energy,
			(value) => onFilterChange({ energy: value }),
		);
		appendFilterRange(
			filtersRow,
			uid,
			'effort',
			t('panel.filter.effort'),
			'text',
			{ from: t('panel.filter.from'), to: t('panel.filter.to') },
			{ from: filter.effortMin, to: filter.effortMax },
			(from, to) => onFilterChange({ effortMin: from, effortMax: to }),
		);

		// Строка поиска — всегда видна; Escape очищает только запрос (§5.3.6).
		const searchWrap = createDiv({ cls: `${PREFIX}-search` });
		searchWrap.appendChild(
			createEl('label', {
				cls: `${PREFIX}-search-label`,
				text: t('panel.search.label'),
				attr: { for: searchId },
			}),
		);
		const searchInput = createEl('input', {
			cls: `${PREFIX}-search-input`,
			attr: {
				id: searchId,
				type: 'search',
				'aria-label': t('panel.search.label'),
				placeholder: t('panel.search.placeholder'),
			},
		}) as HTMLInputElement;
		searchInput.value = filter.query;
		searchInput.addEventListener('input', () => {
			onFilterChange({ query: searchInput.value });
		});
		searchInput.addEventListener('keydown', (event: KeyboardEvent) => {
			if (event.key !== 'Escape') return;
			event.preventDefault();
			searchInput.value = '';
			onFilterChange({ query: '' });
		});
		searchWrap.appendChild(searchInput);

		const filtersToggle = createEl('button', {
			cls: `${PREFIX}-filter-toggle`,
			attr: {
				type: 'button',
				'aria-expanded': String(filtersOpen),
				'aria-controls': filtersId,
			},
		});
		filtersToggle.appendChild(createSpan({ text: t('panel.filter.toggle') }));
		if (activeCount > 0) {
			filtersToggle.setAttribute(
				'aria-label',
				`${t('panel.filter.toggle')} (${activeCount})`,
			);
			filtersToggle.appendChild(
				createSpan({ cls: `${PREFIX}-filter-count`, text: String(activeCount) }),
			);
		}
		const chevron = createSpan({ cls: `${PREFIX}-filter-chevron` });
		setIcon(chevron, 'chevron-down');
		filtersToggle.appendChild(chevron);
		filtersToggle.addEventListener('click', () => {
			filtersOpen = !filtersOpen;
			filtersToggle.setAttribute('aria-expanded', String(filtersOpen));
			(filtersRow as HTMLDivElement).hidden = !filtersOpen;
			fo.onFiltersToggle?.(filtersOpen);
		});
		searchWrap.appendChild(filtersToggle);

		if (activeCount > 0) {
			const reset = createEl('button', {
				cls: `${PREFIX}-filter-reset`,
				attr: { type: 'button', 'aria-label': t('panel.filter.reset') },
				text: t('panel.filter.reset'),
			});
			reset.addEventListener('click', () => fo.onFilterReset?.());
			searchWrap.appendChild(reset);
		}
		panel.appendChild(searchWrap);
		// Строка фильтров и подсказка — последними: их появление не сдвигает
		// и не перестраивает строку поиска и контролы (§5.8 п. 2, T039).
		trailing.push(filtersRow);
		if (activeCount > 0) {
			trailing.push(
				createDiv({
					cls: `${PREFIX}-filter-hint`,
					text: t('panel.filter.manual-order-hint'),
				}),
			);
		}
	}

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
		attr: {
			type: 'button',
			'aria-label': t('panel.button.new-task'),
			title: t('panel.button.new-task'),
		},
	});
	add.appendChild(createSpan({ cls: `${PREFIX}-button-add-icon`, text: '+' }));
	add.appendChild(createSpan({ cls: `${PREFIX}-button-add-text`, text: t('panel.button.new-task') }));
	add.appendChild(createSpan({ cls: `${PREFIX}-button-add-short`, text: t('panel.button.new-task-short') }));
	add.addEventListener('click', () => actions.onAdd?.());
	panel.appendChild(add);

	for (const el of trailing) panel.appendChild(el);

	container.appendChild(panel);
	return panel;
}
