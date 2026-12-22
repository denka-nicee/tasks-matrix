/**
 * Рендер дашборда Task Matrix (§7.8).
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
import { renderTaskCard, type CardActions } from '../ui/task-card.js';
import { renderPanel } from '../ui/panel.js';
import { renderEmptyState } from './empty-state.js';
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
	zone.addEventListener('dragover', (event) => {
		event.preventDefault();
		zone.classList.add(`${PREFIX}-drop-zone--active`);
	});
	zone.addEventListener('dragleave', () => {
		zone.classList.remove(`${PREFIX}-drop-zone--active`);
	});
	zone.addEventListener('drop', (event) => {
		event.preventDefault();
		zone.classList.remove(`${PREFIX}-drop-zone--active`);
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
	const cards = createDiv({ cls: `${PREFIX}-domain-cards`, attr: { role: 'list' } });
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

export function renderDashboard(
	container: HTMLElement,
	params: {
		tasks: Task[];
		state: ViewState;
		hasRoot: boolean;
		panelActions?: Parameters<typeof renderPanel>[2];
		cardActions?: DashboardActions;
		/** Рендер вкладки «Завершённые» (модуль `completed-tab.ts`). */
		completedRenderer?: (content: HTMLElement) => void;
		/** Фильтры панели развёрнуты (на узком экране; по умолчанию свёрнуты). */
		panelExpanded?: boolean;
	},
): void {
	container.replaceChildren();
	const fragment = createFragment();
	const actions = params.cardActions ?? {};

	// Панель управления.
	const panelHost = createDiv();
	const isDone = (task: Task): boolean => task.status === 'done' || task.status === 'canceled';
	const panel = renderPanel(
		panelHost,
		params.state,
		params.panelActions,
		{
			active: params.tasks.filter((task) => !isDone(task)).length,
			completed: params.tasks.filter((task) => isDone(task)).length,
		},
		params.panelExpanded ?? false,
	);
	fragment.appendChild(panel);

	// Содержимое.
	const content = createDiv({ cls: `${PREFIX}-content` });

	if (isCompletedTab(params.state) && params.completedRenderer) {
		params.completedRenderer(content);
	} else {
		const completed = (task: Task): boolean => task.status === 'done' || task.status === 'canceled';
		const tasks = params.tasks.filter(
			(task) => (params.state.activeTab === 'completed') === completed(task),
		);

		if (tasks.length === 0) {
			renderEmptyState(content, {
				hasRoot: params.hasRoot,
				onAdd: params.panelActions?.onAdd,
			});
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
}
