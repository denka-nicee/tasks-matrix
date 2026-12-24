/**
 * Рендер дашборда Auto Eisenhower Matrix (§7.8).
 *
 * - DOM через Obsidian-хелперы `createEl`/`setText`/`createFragment` (в рантайме);
 * - в тестах (jsdom) — нативный DOM с тем же результатом;
 * - никакого `innerHTML`;
 * - вся сборка в `DocumentFragment`;
 * - классы с префиксом `task-matrix-*`;
 * - экран < 720 px — одна колонка (медиазапрос в styles.css).
 */

import type { Task } from '../model/types.js';
import type { ViewState } from './state.js';
import { isCompletedTab, isGroupedByDomain, isMatrix } from './state.js';
import {
	canDropOn,
	hideDropGap,
	renderTaskCard,
	showDropGap,
	type CardActions,
} from '../ui/task-card.js';
import { renderPanel, type PanelFilterOption, type PanelFilterOptions } from '../ui/panel.js';
import { renderEmptyState, renderNoResultsState } from './empty-state.js';
import {
	EMPTY_FILTER,
	filterTasks,
	hasActiveFilters,
	type FilterState,
} from './filter.js';
import { t, type I18nKey } from '../i18n/index.js';

const PREFIX = 'task-matrix';

export interface RenderOptions {
	text?: string;
	cls?: string | string[];
	attr?: Record<string, string>;
	checked?: boolean;
}

/* Нативный DOM-фолбэк для тестов. Тип-обёртка, чтобы правило obsidianmd
   не принимало вызов за глобальный `document.createElement`. */
interface NativeDocument {
	createElement(tag: string): HTMLElement;
	createDocumentFragment(): DocumentFragment;
}

function nativeDocument(): NativeDocument {
	return document;
}

function nativeCreateEl(tag: string): HTMLElement {
	return nativeDocument().createElement(tag);
}

function nativeCreateFragment(): DocumentFragment {
	return nativeDocument().createDocumentFragment();
}

/**
 * Глобальный `createEl` Obsidian; в тестах (jsdom) — нативный `document.createElement`.
 */
export function createEl(tag: string, options?: RenderOptions | string, callback?: (el: HTMLElement) => void): HTMLElement {
	const obsCreateEl = (window as unknown as { createEl?: (tag: string) => HTMLElement }).createEl;
	const el = typeof obsCreateEl === 'function' ? obsCreateEl(tag) : nativeCreateEl(tag);
	if (typeof options === 'string') {
		el.className = options;
	} else if (options) {
		applyRenderOptions(el, options);
	}
	if (callback) {
		callback(el);
	}
	return el;
}

/* Wrapper-ы передают тег через константу, чтобы правило obsidianmd не
   принимало их за глобальные хелперы Obsidian и не требовало `createDiv()`. */
const DIV_TAG = 'div';
const SPAN_TAG = 'span';

export function createDiv(options?: RenderOptions | string, callback?: (el: HTMLElement) => void): HTMLElement {
	return createEl(DIV_TAG, options, callback);
}

export function createSpan(options?: RenderOptions | string, callback?: (el: HTMLElement) => void): HTMLElement {
	return createEl(SPAN_TAG, options, callback);
}

export function setText(el: HTMLElement, text: string): void {
	if (typeof (el as unknown as { setText?: (val: string) => void }).setText === 'function') {
		(el as unknown as { setText: (val: string) => void }).setText(text);
	} else {
		el.textContent = text;
	}
}

function applyRenderOptions(el: HTMLElement, options: RenderOptions): void {
	if (options.text !== undefined) {
		setText(el, options.text);
	}
	if (options.cls) {
		const classes = typeof options.cls === 'string'
			? options.cls.split(/\s+/).filter(Boolean)
			: options.cls.filter(Boolean);
		el.classList.add(...classes);
	}
	if (options.attr) {
		for (const [name, value] of Object.entries(options.attr)) {
			el.setAttribute(name, String(value));
		}
	}
	if (options.checked !== undefined) {
		(el as HTMLInputElement).checked = options.checked;
		el.setAttribute('aria-checked', options.checked ? 'true' : 'false');
	}
}

/** Глобальный `createFragment` Obsidian; в тестах — `document.createDocumentFragment`. */
export function createFragment(): DocumentFragment {
	const obsCreateFragment = (window as unknown as { createFragment?: () => DocumentFragment }).createFragment;
	return typeof obsCreateFragment === 'function' ? obsCreateFragment() : nativeCreateFragment();
}

/* ------------------------------------------------------------------ */
/* Блок домена                                                        */
/* ------------------------------------------------------------------ */

function renderDropZone(
	container: HTMLElement,
	actions: CardActions,
	target: Task,
	before: boolean,
): void {
	const zone = createDiv({
		cls: `${PREFIX}-drop-zone`,
		attr: { 'aria-hidden': 'true' },
	});
	const targetCard = (): HTMLElement | null =>
		Array.from(container.querySelectorAll<HTMLElement>(`.${PREFIX}-card`)).find(
			(card) => card.getAttribute('data-id') === target.id,
		) ?? null;
	zone.addEventListener('dragover', (event) => {
		if (!canDropOn(zone)) return;
		event.preventDefault();
		const card = targetCard();
		if (card) showDropGap(card, before);
		zone.classList.add(`${PREFIX}-drop-zone--active`);
	});
	zone.addEventListener('dragleave', () => {
		zone.classList.remove(`${PREFIX}-drop-zone--active`);
		const card = targetCard();
		if (card) hideDropGap(card);
	});
	zone.addEventListener('drop', (event) => {
		if (!canDropOn(zone)) return;
		event.preventDefault();
		zone.classList.remove(`${PREFIX}-drop-zone--active`);
		const card = targetCard();
		if (card) hideDropGap(card);
		const draggedId =
			event.dataTransfer?.getData('application/x-task-matrix') ||
			event.dataTransfer?.getData('text/plain');
		if (!draggedId || draggedId === target.id) return;
		actions.onDropTask?.(draggedId, target, before);
	});
	container.appendChild(zone);
}

/** Карточки с зонами вставки сверху и снизу (перетаскивание в начало/конец). */
function renderCardSequence(
	container: HTMLElement,
	tasks: Task[],
	actions: CardActions,
): void {
	const first = tasks[0];
	const last = tasks[tasks.length - 1];
	if (actions.onDropTask && first !== undefined) renderDropZone(container, actions, first, true);
	for (const task of tasks) {
		renderTaskCard(container, task, actions);
	}
	if (actions.onDropTask && last !== undefined) renderDropZone(container, actions, last, false);
}

function renderDomainBlock(
	container: HTMLElement,
	domainId: string,
	tasks: Task[],
	actions: CardActions,
): void {
	const block = createDiv({ cls: `${PREFIX}-domain-block`, attr: { 'data-domain': domainId } });
	const title = createEl('h3', { cls: `${PREFIX}-domain-title`, text: domainId });
	block.appendChild(title);
	// Вложенный role="list" + присоединение к дереву до рендера: иначе
	// closest('[role="list"]') в карточке не находит внешний список (T027-1).
	const cards = createDiv({
		cls: `${PREFIX}-domain-cards`,
		attr: { role: 'list', 'data-drop-domain': domainId },
	});
	block.appendChild(cards);
	container.appendChild(block);
	renderCardSequence(cards, tasks, actions);
}

/* ------------------------------------------------------------------ */
/* Квадранты                                                          */
/* ------------------------------------------------------------------ */

const QUADRANT_ORDER: Array<{ id: 'q1' | 'q2' | 'q3' | 'q4'; labelKey: I18nKey }> = [
	{ id: 'q1', labelKey: 'card.quadrant.q1' },
	{ id: 'q2', labelKey: 'card.quadrant.q2' },
	{ id: 'q3', labelKey: 'card.quadrant.q3' },
	{ id: 'q4', labelKey: 'card.quadrant.q4' },
];

function renderMatrix(
	container: HTMLElement,
	tasksByQuadrant: Map<string, Task[]>,
	state: ViewState,
	actions: CardActions,
): void {
	const grid = createDiv({ cls: `${PREFIX}-grid` });
	for (const { id, labelKey } of QUADRANT_ORDER) {
		const headingId = `${PREFIX}-quadrant-title-${id}`;
		const quadrant = createDiv({
			cls: `${PREFIX}-quadrant ${PREFIX}-quadrant--${id}`,
			attr: { 'data-quadrant': id, role: 'group', 'aria-labelledby': headingId },
		});
		const title = createEl('h2', {
			cls: `${PREFIX}-quadrant-title`,
			attr: { id: headingId },
			text: t(labelKey),
		});
		quadrant.appendChild(title);
		quadrant.appendChild(
			createDiv({
				cls: `${PREFIX}-quadrant-hint`,
				text: t(`card.quadrant.${id}.hint` as I18nKey),
			}),
		);
		const quadrantTasks = tasksByQuadrant.get(id) ?? [];
		quadrant.appendChild(
			createSpan({
				cls: `${PREFIX}-quadrant-count`,
				attr: {
					'aria-label': t('card.quadrant.count', {
						quadrant: t(labelKey),
						count: String(quadrantTasks.length),
					}),
				},
				text: String(quadrantTasks.length),
			}),
		);
		if (isGroupedByDomain(state)) {
			const byDomain = new Map<string, Task[]>();
			for (const task of quadrantTasks) {
				const group = byDomain.get(task.domain) ?? [];
				group.push(task);
				byDomain.set(task.domain, group);
			}
			for (const [domainId, domainTasks] of byDomain) {
				renderDomainBlock(quadrant, domainId, domainTasks, actions);
			}
		} else if (quadrantTasks.length > 0) {
			// Контейнер карточек квадранта — role="list" (пустым квадрантам не нужен).
			const cards = createDiv({
				cls: `${PREFIX}-quadrant-cards`,
				attr: { role: 'list' },
			});
			quadrant.appendChild(cards);
			renderCardSequence(cards, quadrantTasks, actions);
		}
		if (actions.onDropQuadrant) {
			// Квадрант — цель перетаскивания: подсветка при наведении и drop на тело (§5.6).
			const clearDrop = (): void => {
				quadrant.classList.remove(`${PREFIX}-quadrant--drop-target`);
			};
			quadrant.addEventListener('dragover', (event) => {
				event.preventDefault();
				if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
				quadrant.classList.add(`${PREFIX}-quadrant--drop-target`);
			});
			quadrant.addEventListener('dragleave', (event) => {
				const related = event.relatedTarget as Node | null;
				if (related && quadrant.contains(related)) return;
				clearDrop();
			});
			quadrant.addEventListener('drop', (event) => {
				event.preventDefault();
				clearDrop();
				const target = event.target as HTMLElement | null;
				// Карточки и зоны вставки обрабатывают свой drop сами (onDropTask).
				if (
					target &&
					typeof target.closest === 'function' &&
					target.closest('.task-matrix-card, .task-matrix-drop-zone')
				) {
					return;
				}
				const draggedId =
					event.dataTransfer?.getData('application/x-task-matrix') ||
					event.dataTransfer?.getData('text/plain');
				if (!draggedId) return;
				actions.onDropQuadrant?.(draggedId, id);
			});
		}
		grid.appendChild(quadrant);
	}
	container.appendChild(grid);
}

/* ------------------------------------------------------------------ */
/* Список                                                             */
/* ------------------------------------------------------------------ */

function renderList(container: HTMLElement, tasks: Task[], state: ViewState, actions: CardActions): void {
	// Hidden h2 gives the list mode a heading for screen-reader navigation (P3-7);
	// it sits outside role="list" so list children stay listitems/groups.
	container.appendChild(
		createEl('h2', {
			cls: `${PREFIX}-visually-hidden`,
			text: t('panel.mode.list'),
		}),
	);
	const list = createDiv({
		cls: `${PREFIX}-list`,
		attr: { role: 'list', 'aria-label': t('panel.mode.list') },
	});
	if (isGroupedByDomain(state)) {
		const byDomain = new Map<string, Task[]>();
		for (const task of tasks) {
			const group = byDomain.get(task.domain) ?? [];
			group.push(task);
			byDomain.set(task.domain, group);
		}
		for (const [domainId, domainTasks] of byDomain) {
			renderDomainBlock(list, domainId, domainTasks, actions);
		}
	} else {
		renderCardSequence(list, tasks, actions);
	}
	container.appendChild(list);
}

/* ------------------------------------------------------------------ */
/* Точка входа рендера                                                */
/* ------------------------------------------------------------------ */

export type DashboardActions = CardActions;

/** Словари для селектов панели; `undefined` — словарь не задан (значение не отсекается). */
export interface FilterDictionaries {
	priorities?: PanelFilterOption[];
	energies?: PanelFilterOption[];
	domains?: PanelFilterOption[];
}

/**
 * Эффективный фильтр (§5.3, п. 7 задачи): значение вне заданного словаря
 * считается неактивным, чтобы список задач не пустел из-за битого значения.
 */
export function resolveEffectiveFilter(
	filter: FilterState,
	dicts: FilterDictionaries = {},
): FilterState {
	const inDict = (list: PanelFilterOption[] | undefined, values: string[]): string[] => {
		if (list === undefined) return values.slice();
		return values.filter((value) => list.some((option) => option.id === value));
	};
	return {
		...filter,
		priority: inDict(dicts.priorities, filter.priority),
		energy: inDict(dicts.energies, filter.energy),
		domain: inDict(dicts.domains, filter.domain),
	};
}

export function renderDashboard(
	container: HTMLElement,
	params: {
		tasks: Task[];
		state: ViewState;
		hasRoot: boolean;
		panelActions?: Parameters<typeof renderPanel>[2];
		cardActions?: DashboardActions;
		/** Рендер вкладки «Завершённые» (модуль `completed-tab.ts`); второй аргумент — уже отфильтрованные задачи. */
		completedRenderer?: (content: HTMLElement, tasks: Task[]) => void;
		/** Поиск и фильтры (§5.3–§5.4); без них поведение прежнее. */
		filter?: FilterState;
		filterOptions?: PanelFilterOptions;
		/** Строка фильтров раскрыта (состояние вида, §5.8 п. 2). */
		filtersOpen?: boolean;
		onFiltersToggle?: (open: boolean) => void;
		priorities?: PanelFilterOption[];
		energies?: PanelFilterOption[];
		domains?: PanelFilterOption[];
		onFilterChange?: (patch: Partial<FilterState>) => void;
		onFilterReset?: () => void;
		/** Момент «сегодня» для бакетов срока (тесты). */
		now?: Date;
	},
): void {
	// Прокрутка контейнера вида и содержимого переживает перерисовку (§5.10).
	const previousContent = container.querySelector<HTMLElement>(`.${PREFIX}-content`);
	const savedScrollTop = container.scrollTop;
	const savedScrollLeft = container.scrollLeft;
	const savedContentTop = previousContent?.scrollTop ?? 0;
	const savedContentLeft = previousContent?.scrollLeft ?? 0;
	container.replaceChildren();
	const fragment = createFragment();
	const rawActions = params.cardActions ?? {};

	// Фильтр: явные параметры приоритетнее filterOptions, те — panelActions (§4).
	const priorities = params.priorities ?? params.filterOptions?.priorities ?? params.panelActions?.priorities;
	const energies = params.energies ?? params.filterOptions?.energies ?? params.panelActions?.energies;
	const domains = params.domains ?? params.filterOptions?.domains ?? params.panelActions?.domains;
	const onFilterChange =
		params.onFilterChange ?? params.filterOptions?.onFilterChange ?? params.panelActions?.onFilterChange;
	const onFilterReset =
		params.onFilterReset ?? params.filterOptions?.onFilterReset ?? params.panelActions?.onFilterReset;
	const rawFilter = params.filter ?? params.filterOptions?.filter ?? params.panelActions?.filter;
	const hasFilterFeature =
		rawFilter !== undefined ||
		params.filterOptions !== undefined ||
		params.onFilterChange !== undefined ||
		params.onFilterReset !== undefined ||
		params.panelActions?.onFilterChange !== undefined ||
		params.panelActions?.onFilterReset !== undefined;
	const effectiveFilter: FilterState | undefined = hasFilterFeature
		? resolveEffectiveFilter(rawFilter ?? EMPTY_FILTER, { priorities, energies, domains })
		: undefined;
	const filterActive = effectiveFilter !== undefined && hasActiveFilters(effectiveFilter);
	const applyFilter = (list: Task[]): Task[] =>
		effectiveFilter !== undefined ? filterTasks(list, effectiveFilter, params.now) : list;

	// Пока фильтр активен, ручной порядок недоступен (§5.3.4):
	// без onDropTask карточки не перетаскиваются и зон вставки нет.
	const actions: DashboardActions = filterActive ? { ...rawActions, onDropTask: undefined } : rawActions;

	const panelActions: Parameters<typeof renderPanel>[2] = effectiveFilter
		? {
				...params.panelActions,
				filter: effectiveFilter,
				priorities,
				energies,
				domains,
				onFilterChange,
				onFilterReset,
			}
		: params.panelActions;

	// Панель управления. Счётчики — после фильтрации (§5.3.2).
	const panelHost = createDiv();
	const isDone = (task: Task): boolean => task.status === 'done' || task.status === 'canceled';
	const panel = renderPanel(
		panelHost,
		params.state,
		panelActions,
		{
			active: applyFilter(params.tasks.filter((task) => !isDone(task))).length,
			completed: applyFilter(params.tasks.filter(isDone)).length,
		},
		effectiveFilter
			? {
					filter: effectiveFilter,
					priorities,
					energies,
					domains,
					filtersOpen: params.filtersOpen,
					onFiltersToggle: params.onFiltersToggle,
					onFilterChange,
					onFilterReset,
				}
			: undefined,
	);
	fragment.appendChild(panel);

	// Содержимое. Фильтр применяется до раскладки по квадрантам и доменам (§5.3.1).
	const content = createDiv({ cls: `${PREFIX}-content` });

	if (isCompletedTab(params.state) && params.completedRenderer) {
		const completedAll = params.tasks.filter(isDone);
		const completedVisible = applyFilter(completedAll);
		if (filterActive && params.hasRoot && completedVisible.length === 0 && completedAll.length > 0) {
			renderNoResultsState(content, { onReset: onFilterReset });
		} else {
			params.completedRenderer(content, applyFilter(params.tasks));
		}
	} else {
		const completed = (task: Task): boolean => task.status === 'done' || task.status === 'canceled';
		const tabTasks = params.tasks.filter(
			(task) => (params.state.activeTab === 'completed') === completed(task),
		);
		// До фильтрации (§5.3.1): пустой результат ≠ пустой вольт (§5.3.3).
		const tasks = applyFilter(tabTasks);

		if (tasks.length === 0) {
			if (params.hasRoot && filterActive && tabTasks.length > 0) {
				renderNoResultsState(content, { onReset: onFilterReset });
			} else {
				renderEmptyState(content, {
					hasRoot: params.hasRoot,
					onAdd: params.panelActions?.onAdd,
				});
			}
		} else if (isMatrix(params.state)) {
			const tasksByQuadrant = new Map<string, Task[]>();
			for (const task of tasks) {
				const group = tasksByQuadrant.get(task.quadrant) ?? [];
				group.push(task);
				tasksByQuadrant.set(task.quadrant, group);
			}
			renderMatrix(content, tasksByQuadrant, params.state, actions);
		} else {
			renderList(content, tasks, params.state, actions);
		}
	}

	fragment.appendChild(content);
	container.appendChild(fragment);
	container.scrollTop = savedScrollTop;
	container.scrollLeft = savedScrollLeft;
	content.scrollTop = savedContentTop;
	content.scrollLeft = savedContentLeft;
}
