/**
 * Вид `ItemView` дашборда Auto Eisenhower Matrix (§6.5, §7.8, FR-14, NFR-7).
 *
 * - тип `task-matrix-view`, `getViewType()`/`getDisplayText()`/`getIcon()`;
 * - состояние переключателей/вкладки в `settings.view`;
 * - перерисовывается по сигналу `TaskStore` и по методу `refresh()`;
 * - все действия задачи идут через `task-menu.ts` и сохраняются точечно в файл
 *   (`writeNote`/`writeListItem`, `writeBoost`/`resetBoost`) с проверкой конфликта;
 * - вкладка «Завершённые» рендерится модулем `completed-tab.ts`;
 * - меню доступно с клавиатуры, по правому клику и long-press (мобильные).
 */

import { ItemView, MarkdownRenderer, Notice, TFile, getLanguage, type WorkspaceLeaf } from 'obsidian';

import { TaskStore } from '../data/task-store.js';
import type { Quadrant, Status, Task, TaskMatrixSettings } from '../model/types.js';
import { today } from '../core/dates.js';
import { defaultDomain, subdomainWeight } from '../core/domain.js';
import { scoreTask } from '../core/scoring.js';
import { writeNote } from '../data/write-note.js';
import type { FileRef } from '../data/write-note.js';
import { writeListItem } from '../data/write-list.js';
import {
	addSubdomainToDomain,
	collectDomains,
	collectListFiles,
	ensureDomainFolder,
} from '../data/domains-ops.js';
import { resetBoost, writeBoost, calculateBoost } from './reorder.js';
import { renderDashboard, createDiv, createEl, resolveEffectiveFilter, type FilterDictionaries } from './render.js';
import {
	EMPTY_FILTER,
	filterTasks,
	hasActiveFilters,
	type FilterState,
} from './filter.js';
import { renderCompletedTab } from './completed-tab.js';
import { initialViewState, type ViewState } from './state.js';
import { renderTaskMenu, type TaskMenuActions } from '../ui/task-menu.js';
import { openTaskForm, type TaskFormAddKind, type TaskFormAddValue } from '../ui/task-form.js';
import { openEditForm } from '../ui/edit-form.js';
import { TaskPreviewPopover } from '../ui/preview-popover.js';
import { flattenInlineMarkup } from '../ui/task-card.js';
import { bindEscapeClose, bindOutsideClose, focusFirst } from '../ui/a11y.js';import { addDictionaryEntry } from '../settings/dictionaries.js';
import { setLocale, t, type I18nKey } from '../i18n/index.js';

const XHTML = 'http://www.w3.org/1999/xhtml';

/** Язык интерфейса по Obsidian `getLanguage()` (fallback navigator.language, §5.14 п. 5). */
function resolveViewLocale(): 'en' | 'ru' {
	const language = getLanguage();
	const detected =
		language || (typeof navigator !== 'undefined' && navigator.language) || 'en';
	return detected.toLowerCase().startsWith('ru') ? 'ru' : 'en';
}

export class TaskMatrixView extends ItemView {
	private readonly settings: TaskMatrixSettings;
	private readonly store: TaskStore;
	private readonly persist?: () => void;
	private state: ViewState;
	/**
	 * Состояние поиска/фильтров (§5.4): живёт только в открытом виде,
	 * в `settings.view` не пишется и между сессиями не сохраняется.
	 */
	private filter: FilterState = { ...EMPTY_FILTER };
	/** Строка фильтров раскрыта; переживает перерисовку панели (§5.8 п. 2). */
	private filtersOpen = false;
	private unsubscribe?: () => void;

	/** Задачи последней сборки — источник порядка для «Выше»/«Ниже». */
	private tasks: Task[] = [];
	private menuEl: HTMLElement | null = null;
	private menuCleanup: Array<() => void> = [];
	/** Кнопка, открывшая меню: на неё возвращается фокус при закрытии (P2-6). */
	private menuTrigger: HTMLElement | null = null;
	private menuTaskId: string | null = null;
	private menuTriggerAction = 'menu';
	/** После записи из <select> меню переоткрывается, а не закрывается записью (P2-5). */
	private menuReopen: { taskId: string; selectAction: string } | null = null;
	private previewPopover?: TaskPreviewPopover;

	constructor(
		leaf: WorkspaceLeaf,
		settings: TaskMatrixSettings,
		store: TaskStore,
		persist?: () => void,
	) {
		super(leaf);
		this.settings = settings;
		this.store = store;
		this.persist = persist;
		this.state = initialViewState(settings);
	}

	getViewType(): string {
		return 'task-matrix-view';
	}

	getDisplayText(): string {
		return t('view.title');
	}

	getIcon(): string {
		return 'layout-grid';
	}

	protected async onOpen(): Promise<void> {
		this.filter = { ...EMPTY_FILTER };
		setLocale(resolveViewLocale());
		this.contentEl.classList.add('task-matrix-view');
		await this.render();
		this.unsubscribe = this.store.onUpdate(() => this.refresh());
	}

	protected async onClose(): Promise<void> {
		this.unsubscribe?.();
		this.unsubscribe = undefined;
		this.previewPopover?.hide();
		this.closeMenu(false);
	}

	/** Полная перерисовка вида (вызывается также извне при смене состояния). */
	refresh(): void {
		void this.render();
	}

	/** Словари панели из настроек и доменов; домены задач добавляются к найденным папкам. */
	private filterDictionaries(tasks: Task[] = this.tasks): FilterDictionaries {
		const labelOf = (kind: 'priority' | 'energy', id: string, defLabel?: string): string => {
			if (defLabel !== undefined) return defLabel;
			const key = `value.${kind}.${id}` as I18nKey;
			const translated = t(key);
			return translated === key ? id : translated;
		};
		let collected: Array<{ id: string; label?: string }> = [];
		try {
			collected = collectDomains(this.app, this.settings);
		} catch {
			collected = [];
		}
		const domains = new Map<string, string>();
		for (const domain of collected) domains.set(domain.id, domain.label ?? domain.id);
		for (const task of tasks) {
			if (!domains.has(task.domain)) domains.set(task.domain, task.domain);
		}
		return {
			priorities: this.settings.priorities.map((def) => ({
				id: def.id,
				label: labelOf('priority', def.id, def.label),
			})),
			energies: this.settings.energies.map((def) => ({
				id: def.id,
				label: labelOf('energy', def.id, def.label),
			})),
			domains: [...domains.entries()].map(([id, label]) => ({ id, label })),
		};
	}

	/** Фильтр с отсечёнными значениями вне словарей (§5.3, п. 7): они неактивны. */
	private effectiveFilter(tasks: Task[] = this.tasks): FilterState {
		return resolveEffectiveFilter(this.filter, this.filterDictionaries(tasks));
	}

	private isFilterActive(): boolean {
		return hasActiveFilters(this.effectiveFilter());
	}

	/** Восстанавливает фокус в поиске/фильтре после перерисовки панели от ввода. */
	private restoreFilterFocus(saved: {
		kind: 'search' | 'input' | 'multi';
		index: number;
		start: number | null;
		end: number | null;
		/** Для мультиселекта: ключ фильтра и значение чекбокса (null — триггер). */
		key?: string;
		value?: string | null;
	} | null): void {
		if (!saved) return;
		if (saved.kind === 'multi' && saved.key !== undefined) {
			const multi = this.contentEl.querySelector<HTMLElement>(
				`.task-matrix-filter-multi[data-filter-key="${saved.key}"]`,
			);
			if (!multi) return;
			const trigger = multi.querySelector<HTMLButtonElement>(
				'.task-matrix-filter-multi-trigger',
			);
			if (saved.value !== undefined && saved.value !== null) {
				const checkbox = Array.from(
					multi.querySelectorAll<HTMLInputElement>('.task-matrix-filter-checkbox'),
				).find((input) => input.value === saved.value);
				if (checkbox) {
					if (trigger?.getAttribute('aria-expanded') === 'false') trigger.click();
					checkbox.focus();
					return;
				}
			}
			trigger?.focus();
			return;
		}
		const selector =
			saved.kind === 'search' ? '.task-matrix-search-input' : '.task-matrix-filter-input';
		const target = this.contentEl.querySelectorAll<HTMLElement>(selector)[saved.index];
		if (!target) return;
		target.focus();
		if (saved.kind === 'search' && saved.start !== null && saved.end !== null) {
			const input = target as HTMLInputElement;
			if (typeof input.setSelectionRange === 'function') {
				try {
					input.setSelectionRange(saved.start, saved.end);
				} catch {
					// jsdom/браузер могут не поддерживать selection у этого типа поля.
				}
			}
		}
	}

	private async render(): Promise<void> {
		// Перерисовка уничтожает меню и его кнопку-инициатор: запоминаем задачу,
		// чтобы после сборки вернуть фокус новой кнопке (или переоткрыть меню
		// после смены селекта), а не оставить фокус в body (P2-5, P2-6).
		const reopen = this.menuReopen;
		this.menuReopen = null;
		const restoreTaskId = this.menuEl ? (reopen?.taskId ?? this.menuTaskId) : null;
		const restoreAction = this.menuTriggerAction;
		this.closeMenu(false);
		this.previewPopover?.hide();
		const doc = this.contentEl.ownerDocument;
		const activeEl = doc?.activeElement;
		let savedFocus: {
			kind: 'search' | 'input' | 'multi';
			index: number;
			start: number | null;
			end: number | null;
			key?: string;
			value?: string | null;
		} | null = null;
		if (activeEl instanceof HTMLInputElement && activeEl.classList.contains('task-matrix-search-input')) {
			savedFocus = { kind: 'search', index: 0, start: activeEl.selectionStart, end: activeEl.selectionEnd };
		} else if (
			activeEl instanceof HTMLInputElement &&
			activeEl.classList.contains('task-matrix-filter-checkbox')
		) {
			const key = activeEl
				.closest('.task-matrix-filter-multi')
				?.getAttribute('data-filter-key');
			if (key) {
				savedFocus = {
					kind: 'multi',
					index: 0,
					start: null,
					end: null,
					key,
					value: activeEl.value,
				};
			}
		} else if (
			activeEl instanceof HTMLButtonElement &&
			activeEl.classList.contains('task-matrix-filter-multi-trigger')
		) {
			const key = activeEl
				.closest('.task-matrix-filter-multi')
				?.getAttribute('data-filter-key');
			if (key) {
				savedFocus = { kind: 'multi', index: 0, start: null, end: null, key, value: null };
			}
		} else if (
			activeEl instanceof HTMLInputElement &&
			activeEl.classList.contains('task-matrix-filter-input')
		) {
			const inputs = Array.from(this.contentEl.querySelectorAll('.task-matrix-filter-input'));
			const index = inputs.indexOf(activeEl);
			if (index >= 0) savedFocus = { kind: 'input', index, start: null, end: null };
		}

		const tasks = await this.store.buildTasks(this.app, this.settings);
		this.tasks = tasks;

		// Фильтр не сбрасывается событиями хранилища, переключением вкладки
		// и режимов (§5.4.3–5.4.4); рендер применяет его к новому списку.
		const dicts = this.filterDictionaries(tasks);
		const effective = resolveEffectiveFilter(this.filter, dicts);
		const filterActive = hasActiveFilters(effective);
		const onFilterChange = (patch: Partial<FilterState>): void => {
			this.filter = { ...this.filter, ...patch };
			this.refresh();
		};
		const onFilterReset = (): void => {
			this.filter = { ...EMPTY_FILTER };
			this.refresh();
		};

		renderDashboard(this.contentEl, {
			tasks,
			state: this.state,
			hasRoot: !!this.settings.tasksRoot,
			filter: effective,
			priorities: dicts.priorities,
			energies: dicts.energies,
			domains: dicts.domains,
			filtersOpen: this.filtersOpen,
			onFiltersToggle: (open) => {
				this.filtersOpen = open;
			},
			onFilterChange,
			onFilterReset,
			panelActions: {
				onModeChange: (matrix) => {
					this.state.showQuadrants = matrix;
					this.settings.view.showQuadrants = matrix;
					this.persist?.();
					this.refresh();
				},
				onGroupingChange: (grouped) => {
					this.state.groupByDomain = grouped;
					this.settings.view.groupByDomain = grouped;
					this.persist?.();
					this.refresh();
				},
				onManualOrderChange: (manual) => {
					this.state.manualOrder = manual;
					this.settings.view.manualOrder = manual;
					this.persist?.();
					// Кэш задач хранит разрешённый квадрант по старому режиму — пересобираем.
					this.store.invalidateAll();
					this.refresh();
				},
				onResetOrder: () => void this.resetManualOrder(),
				onTab: (tab) => this.setTab(tab),
				onAdd: () => this.openCreateForm(),
				filter: effective,
				priorities: dicts.priorities,
				energies: dicts.energies,
				domains: dicts.domains,
				onFilterChange,
				onFilterReset,
			},
			cardActions: {
				onToggle: (task) => void this.toggleStatus(task),
				onOpenLink: (task) => void this.openTaskTarget(task),
				onOpenSource: (task) => void this.openFile(task.filePath, task.line),
				onMenu: (task, anchor) => this.openMenu(task, anchor),
				onPreview: (task, card, event) => this.openPreview(task, card, event),
				priorities: dicts.priorities,
				energies: dicts.energies,
				renderInlineMarkdown: (markdown, el, sourcePath) =>
					this.renderInlineMarkdown(markdown, el, sourcePath),
				// При активном фильтре перетаскивание не стартует (§5.3.4).
				onDropTask: filterActive
					? undefined
					: (draggedId, target, before) => void this.dropTask(draggedId, target, before),
				onDropQuadrant: filterActive
					? undefined
					: (draggedId, quadrant) => void this.dropToQuadrant(draggedId, quadrant),
				onSetPriority: (task, anchor) => this.openPriorityMenu(task, anchor),
			},
			completedRenderer: (content, filtered) => {
				renderCompletedTab(content, this.app, filtered ?? filterTasks(tasks, effective), this.state, {
					onReturnToWork: () => {
						this.store.invalidateAll();
						this.refresh();
					},
					onOpenLink: (task) => void this.openTaskTarget(task),
					onOpenSource: (task) => void this.openFile(task.filePath, task.line),
					priorities: dicts.priorities,
					energies: dicts.energies,
					onPreview: (task, card, event) => this.openPreview(task, card, event),
					renderInlineMarkdown: (markdown, el, sourcePath) =>
						this.renderInlineMarkdown(markdown, el, sourcePath),
				});
			},
		});

		// task-card ставит кнопке haspopup=menu; меню — dialog-поповер (P2-5):
		// нормилизуем закрытое состояние в виде, карточку не трогаем.
		for (const btn of Array.from(this.contentEl.querySelectorAll<HTMLElement>('[data-action="menu"]'))) {
			btn.setAttribute('aria-haspopup', 'dialog');
			btn.setAttribute('aria-expanded', 'false');
		}

		if (reopen) {
			const task = this.tasks.find((candidate) => candidate.id === reopen.taskId);
			const trigger = task ? this.findTaskTrigger(task.id, 'menu') : null;
			if (task && trigger) {
				this.openMenu(task, trigger, reopen.selectAction);
			} else if (restoreTaskId) {
				this.focusViewContainer();
			}
		} else if (restoreTaskId && !this.focusTaskTrigger(restoreTaskId, restoreAction)) {
			this.focusViewContainer();
		}

		this.restoreFilterFocus(savedFocus);
	}

	/** Переключение вкладки (используется панелью и командой `open-completed`). */
	setTab(tab: 'active' | 'completed'): void {
		this.state.activeTab = tab;
		this.settings.view.activeTab = tab;
		this.persist?.();
		this.refresh();
	}

	/* ------------------------------------------------------------------ */
	/* Файлы и запись                                                     */
	/* ------------------------------------------------------------------ */

	/**
	 * `TFile` задачи. Если файла нет — возвращается объект с тем же путём:
	 * `writeNote`/`writeListItem` сами обнаружат конфликт и покажут `Notice`.
	 */
	private resolveFile(task: Task): TFile | FileRef {
		const existing = this.app.vault.getAbstractFileByPath(task.filePath);
		if (existing instanceof TFile) return existing;
		return {
			path: task.filePath,
			basename: (task.filePath.split('/').pop() ?? '').replace(/\.md$/, ''),
		};
	}

	private writeOptions(): { invalidateFile: (path: string) => void; refresh: () => void } {
		return {
			invalidateFile: (path: string) => this.store.invalidateFile(path),
			refresh: () => this.refresh(),
		};
	}

	/** Точечная запись полей задачи: заметка — frontmatter, список — параметры пункта. */
	private async applyChanges(
		task: Task,
		changes: Record<string, unknown>,
	): Promise<void> {
		const file = this.resolveFile(task);
		const options = this.writeOptions();
		if (task.source === 'list') {
			const idOrLine = task.itemId ?? task.line;
			if (idOrLine === undefined) {
				new Notice(t('notice.error'));
				return;
			}
			await writeListItem(this.app, file, idOrLine, changes, options);
			return;
		}
		await writeNote(this.app, file, changes, options);
	}

	private async toggleStatus(task: Task): Promise<void> {
		const previous = task.status;
		const next: Status = task.status === 'done' || task.status === 'canceled' ? 'todo' : 'done';
		await this.applyChanges(task, { status: next });
		if (next === 'done') this.showUndoToast(task, previous);
	}

	/**
	 * Ненавязчивая отмена завершения: тост в активном окне (§7.13).
	 * role=status — только на тексте, кнопка отмены вне статус-региона (P2-9);
	 * тост фокус не перехватывает, таймер 10 с стоит на hover/focus.
	 */
	private showUndoToast(task: Task, previous: Status): void {
		const doc = this.contentEl.ownerDocument;
		const toast = doc.createElementNS(XHTML, 'div');
		toast.className = 'task-matrix-toast';
		const text = doc.createElementNS(XHTML, 'span');
		text.setAttribute('role', 'status');
		text.textContent = `${t('notice.completed')}: ${task.displayTitle}`;
		const undo = doc.createElementNS(XHTML, 'button') as HTMLButtonElement;
		undo.className = 'task-matrix-toast-undo';
		undo.type = 'button';
		undo.textContent = t('notice.undo');

		let timer: number | undefined;
		let remaining = 10000;
		let deadline = 0;
		let hovering = false;
		let focusing = false;
		const dismiss = (): void => {
			if (timer !== undefined) window.clearTimeout(timer);
			timer = undefined;
			toast.remove();
		};
		const arm = (): void => {
			deadline = Date.now() + remaining;
			timer = window.setTimeout(dismiss, remaining);
		};
		const pause = (): void => {
			if (timer === undefined) return;
			window.clearTimeout(timer);
			timer = undefined;
			remaining = Math.max(0, deadline - Date.now());
		};
		const resume = (): void => {
			if (!hovering && !focusing && timer === undefined) arm();
		};
		undo.addEventListener('click', () => {
			dismiss();
			void this.applyChanges(task, { status: previous });
		});
		toast.addEventListener('pointerenter', () => {
			hovering = true;
			pause();
		});
		toast.addEventListener('pointerleave', () => {
			hovering = false;
			resume();
		});
		toast.addEventListener('focusin', () => {
			focusing = true;
			pause();
		});
		toast.addEventListener('focusout', (event) => {
			const next = event.relatedTarget as Node | null;
			if (next && toast.contains(next)) return;
			focusing = false;
			resume();
		});
		toast.append(text, undo);
		doc.body.appendChild(toast);
		arm();
	}

	private async setPriority(task: Task, priority: string): Promise<void> {
		await this.applyChanges(
			task,
			task.source === 'list' ? { priority } : { priority: priority || undefined },
		);
	}

	private async setQuadrant(task: Task, quadrant: Quadrant | 'auto'): Promise<void> {
		if (quadrant === 'auto') {
			await this.applyChanges(
				task,
				task.source === 'list' ? { quadrant: '' } : { quadrant: undefined },
			);
			return;
		}
		await this.applyChanges(task, { quadrant });
	}

	/** Открывает связанную заметку или источник; для пункта списка — на строке. */
	private async openTaskTarget(task: Task): Promise<void> {
		if (task.linkPath) {
			await this.openFile(task.linkPath);
			return;
		}
		await this.openFile(task.filePath, task.line);
	}

	/** Открывает файл; для пункта списка — сразу на нужной строке (FR-13). */
	private async openFile(path: string, line?: number): Promise<void> {
		const file = this.app.vault.getAbstractFileByPath(path);
		if (!(file instanceof TFile)) return;
		const leaf = this.app.workspace.getLeaf(false);
		await leaf.openFile(file, line !== undefined ? { eState: { line } } : undefined);
	}

	/**
	 * Ctrl/Cmd-наведение (§5.4): заметка — штатное превью Obsidian через
	 * `hover-link`, пункт списка — поповер с описанием только этого пункта.
	 */
	private openPreview(task: Task, card: HTMLElement, event: MouseEvent): void {
		if (task.source === 'note') {
			this.app.workspace.trigger('hover-link', {
				event,
				source: 'task-matrix',
				hoverParent: this.leaf,
				targetEl: card,
				linktext: task.filePath,
				sourcePath: task.filePath,
			});
			return;
		}
		if (!this.previewPopover) {
			this.previewPopover = new TaskPreviewPopover(this.app, this);
		}
		this.previewPopover.show(task, card);
	}

	/** Инлайн-markdown заголовка карточки; без обёрток `<p>` и вложенных ссылок. */
	private renderInlineMarkdown(markdown: string, el: HTMLElement, sourcePath: string): void {
		void MarkdownRenderer.render(this.app, markdown, el, sourcePath, this).then(() => {
			flattenInlineMarkup(el);
		});
	}

	/* ------------------------------------------------------------------ */
	/* Меню                                                               */
	/* ------------------------------------------------------------------ */

	private menuActions(): TaskMenuActions {
		return {
			onOpenLink: (task) => this.openTaskTarget(task),
			onOpenSource: (task) => this.openFile(task.filePath, task.line),
			onEdit: (task) => this.openEditForm(task),
			onSetPriority: async (task, priority) => {
				this.menuReopen = { taskId: task.id, selectAction: 'set-priority' };
				await this.setPriority(task, priority);
				// Запись без refresh (конфликт) флаг не потребила — меню остаётся как есть.
				this.menuReopen = null;
			},
			onSetQuadrant: async (task, quadrant) => {
				this.menuReopen = { taskId: task.id, selectAction: 'set-quadrant' };
				await this.setQuadrant(task, quadrant);
				this.menuReopen = null;
			},
			onMoveUp: (task) => this.move(task, -1),
			onMoveDown: (task) => this.move(task, 1),
			onResetBoost: (task) => this.doResetBoost(task),
			onToggleStatus: (task) => this.toggleStatus(task),
			onSetStatus: (task, status) => this.applyChanges(task, { status }),
			onReturnAuto: (task) => this.setQuadrant(task, 'auto'),
		};
	}

	private openMenu(task: Task, anchor: HTMLElement, focusSelectAction?: string): void {
		this.closeMenu();
		const doc = this.contentEl.ownerDocument;
		const menu = renderTaskMenu(doc.body, task, this.settings.priorities, this.menuActions());
		menu.classList.add('task-matrix-menu--floating');
		this.positionMenu(menu, anchor, 260);

		const trigger = this.resolveMenuTrigger(anchor);
		trigger.setAttribute('aria-haspopup', 'dialog');
		trigger.setAttribute('aria-expanded', 'true');
		this.menuTrigger = trigger;
		this.menuTaskId = task.id;
		this.menuTriggerAction = 'menu';

		// Пока фильтр активен, ручной порядок недоступен (§5.3.4).
		if (this.isFilterActive()) {
			for (const btn of Array.from(
				menu.querySelectorAll<HTMLButtonElement>('[data-action="onMoveUp"], [data-action="onMoveDown"]'),
			)) {
				btn.disabled = true;
				btn.setAttribute('aria-disabled', 'true');
				btn.setAttribute('title', t('panel.filter.manual-order-hint'));
			}
		}

		this.menuEl = menu;
		this.menuCleanup.push(bindEscapeClose(menu, () => this.closeMenu()));
		this.menuCleanup.push(bindOutsideClose(menu, () => this.closeMenu(), doc));
		const select = focusSelectAction
			? menu.querySelector<HTMLElement>(`select[data-action="${focusSelectAction}"]`)
			: null;
		if (select) select.focus();
		else focusFirst(menu);
	}

	/**
	 * Позиционирует меню у якоря внутри окна (P3-6): высота измеряется по
	 * фактическому меню; если снизу не хватает места — раскрывается вверх,
	 * max-height от доступной стороны, а не константа.
	 */
	private positionMenu(menu: HTMLElement, anchor: HTMLElement, width: number): void {
		const doc = this.contentEl.ownerDocument;
		const rect = anchor.getBoundingClientRect();
		const margin = 8;
		const gap = 4;
		const viewportWidth = doc.documentElement.clientWidth;
		const viewportHeight = doc.documentElement.clientHeight;
		const left = Math.max(margin, Math.min(rect.right - width, viewportWidth - width - margin));
		menu.style.left = `${left}px`;
		menu.style.width = `${width}px`;

		const menuHeight = menu.scrollHeight || menu.offsetHeight;
		const spaceBelow = Math.max(0, viewportHeight - margin - (rect.bottom + gap));
		const spaceAbove = Math.max(0, rect.top - gap - margin);
		const flip = menuHeight > spaceBelow && spaceAbove > spaceBelow;
		const available = flip ? spaceAbove : spaceBelow;
		const rendered = menuHeight > 0 ? Math.min(menuHeight, available) : available;
		const top = flip ? rect.top - gap - rendered : rect.bottom + gap;
		menu.style.maxHeight = `${available}px`;
		menu.style.top = `${Math.max(margin, top)}px`;
	}

	/** Кнопка «Действия» карточки: якорь может быть самой кнопкой или карточкой (contextmenu/long-press). */
	private resolveMenuTrigger(anchor: HTMLElement): HTMLElement {
		if (anchor.getAttribute('data-action') === 'menu') return anchor;
		return anchor.querySelector<HTMLElement>('[data-action="menu"]') ?? anchor;
	}

	/** Новая кнопка-инициатор задачи после перерисовки; null, если карточки больше нет. */
	private findTaskTrigger(taskId: string, action: string): HTMLElement | null {
		const card = Array.from(this.contentEl.querySelectorAll('.task-matrix-card')).find(
			(el) => el.getAttribute('data-id') === taskId,
		);
		return card?.querySelector<HTMLElement>(`[data-action="${action}"]`) ?? null;
	}

	private focusTaskTrigger(taskId: string, action: string): boolean {
		const trigger = this.findTaskTrigger(taskId, action);
		if (!trigger) return false;
		trigger.focus();
		return true;
	}

	/** Карточка исчезла из вида — фокус на контейнер вида, но не в body (P2-6). */
	private focusViewContainer(): void {
		if (!this.contentEl.hasAttribute('tabindex')) {
			this.contentEl.setAttribute('tabindex', '-1');
		}
		this.contentEl.focus();
	}

	private closeMenu(restoreFocus = true): void {
		const trigger = this.menuTrigger;
		const taskId = this.menuTaskId;
		const action = this.menuTriggerAction;
		for (const cleanup of this.menuCleanup) cleanup();
		this.menuCleanup = [];
		this.menuEl?.remove();
		this.menuEl = null;
		this.menuTrigger = null;
		this.menuTaskId = null;
		trigger?.setAttribute('aria-expanded', 'false');
		if (!restoreFocus || (!trigger && !taskId)) return;
		if (trigger?.isConnected) {
			trigger.focus();
			return;
		}
		if (taskId && this.focusTaskTrigger(taskId, action)) return;
		this.focusViewContainer();
	}

	/** Быстрый выбор приоритета по клику на чип (FR-14). */
	private openPriorityMenu(task: Task, anchor: HTMLElement): void {
		this.closeMenu();
		const doc = this.contentEl.ownerDocument;
		const menu = createDiv({
			cls: 'task-matrix-menu task-matrix-menu--floating',
			attr: { role: 'dialog', 'aria-label': t('menu.priority') },
		});
		const options: Array<{ id: string; label: string }> = [
			{ id: '', label: '—' },
			...this.settings.priorities.map((def) => {
				const key = `value.priority.${def.id}` as I18nKey;
				const translated = t(key);
				return { id: def.id, label: def.label ?? (translated === key ? def.id : translated) };
			}),
		];
		for (const option of options) {
			const active = (task.priority ?? '') === option.id;
			const button = createEl('button', {
				cls: `task-matrix-menu-item${active ? ' task-matrix-menu-item--active' : ''}`,
				attr: { type: 'button', 'data-priority': option.id },
				text: option.label,
			});
			button.addEventListener('click', () => {
				void (async () => {
					await this.setPriority(task, option.id);
					// Успешная запись уже закрыла меню перерисовкой и вернула фокус
					// чипу; при конфликте (без refresh) закрываем здесь.
					this.closeMenu();
				})();
			});
			menu.appendChild(button);
		}
		doc.body.appendChild(menu);
		this.positionMenu(menu, anchor, 200);

		anchor.setAttribute('aria-haspopup', 'dialog');
		anchor.setAttribute('aria-expanded', 'true');
		this.menuTrigger = anchor;
		this.menuTaskId = task.id;
		this.menuTriggerAction = 'priority';

		this.menuEl = menu;
		this.menuCleanup.push(bindEscapeClose(menu, () => this.closeMenu()));
		this.menuCleanup.push(bindOutsideClose(menu, () => this.closeMenu(), doc));
		focusFirst(menu);
	}

	/* ------------------------------------------------------------------ */
	/* Ручной порядок                                                     */
	/* ------------------------------------------------------------------ */

	/**
	 * Активные задачи визуальной группы: того же квадранта/домена
	 * (или все в режиме списка). `quadrant` — целевой квадрант для drop,
	 * `domainId` — целевой домен группы назначения.
	 */
	private visualGroup(
		task: Task,
		quadrant: Quadrant | undefined = task.quadrant,
		domainId: string = task.domain,
	): Task[] {
		const active = this.tasks.filter(
			(candidate) => candidate.status === 'todo' || candidate.status === 'doing',
		);
		// Видимая группа: квадрант — только в матрице; домен — при группировке
		// по доменам в любом режиме; иначе весь плоский список (§5.17 п. 2–3).
		let group = active;
		if (this.state.showQuadrants) {
			group = group.filter((candidate) => candidate.quadrant === quadrant);
		}
		if (this.state.groupByDomain) {
			group = group.filter((candidate) => candidate.domain === domainId);
		}
		return group;
	}

	/** Включает ручной режим и сохраняет настройку (§5.6 п. 2). */
	private enableManualMode(): void {
		if (this.state.manualOrder) return;
		this.state.manualOrder = true;
		this.settings.view.manualOrder = true;
		this.store.invalidateAll();
		this.persist?.();
	}

	/**
	 * Оценка задачи по формуле §7.5 для расчёта `boost`.
	 * Учитывает веса домена/поддомена: в плоском виде они влияют на порядок,
	 * поэтому соседи назначения оцениваются так же, как в `task-store`.
	 */
	private scoreParts(
		task: Task,
		domainDefs?: Map<string, ReturnType<typeof defaultDomain>>,
	): { baseValue: number; effortFactor: number; energyFactor: number } {
		const domainDef = domainDefs?.get(task.domain) ?? defaultDomain(task.domain);
		const { components } = scoreTask(
			{
				priority: task.priority,
				due: task.due,
				effort: task.effort,
				energy: task.energy,
				boost: 0,
				domainWeight: domainDef.weight,
				subdomainWeight: subdomainWeight(domainDef, task.subdomain),
				listWeight: task.listWeight,
			},
			this.settings,
			today(),
		);
		return {
			baseValue: components.baseValue,
			effortFactor: components.effortFactor,
			energyFactor: components.energyFactor,
		};
	}

	private async move(task: Task, direction: -1 | 1): Promise<void> {
		if (this.isFilterActive()) return;
		const group = this.visualGroup(task);
		const index = group.findIndex((candidate) => candidate.id === task.id);
		if (index === -1) return;

		// После сдвига задача встаёт между соседями назначения:
		// «Выше» → выше текущего верхнего соседа; «Ниже» → ниже нижнего.
		const above = direction === -1 ? group[index - 2] : group[index + 1];
		const below = direction === -1 ? group[index - 1] : group[index + 2];
		await this.writePosition(task, above, below);
	}

	/**
	 * Ставит задачу между `above` и `below` (по визуальному порядку).
	 * Крайние случаи: только `below` — в начало группы, только `above` — в конец.
	 */
	private async writePosition(
		task: Task,
		above: Task | undefined,
		below: Task | undefined,
	): Promise<void> {
		if (above === undefined && below === undefined) return;
		const domainDefs = new Map(
			collectDomains(this.app, this.settings).map((def) => [def.id, def]),
		);
		const scoreOf = (candidate: Task): number => {
			const parts = this.scoreParts(candidate, domainDefs);
			// Полная оценка (как в task-store): (base + boost) / effortFactor * energyFactor.
			return (
				((parts.baseValue + (candidate.boost ?? 0)) / parts.effortFactor) *
				parts.energyFactor
			);
		};

		let upper: { score: number } | null = null;
		let lower: { score: number } | null = null;
		if (above !== undefined && below !== undefined) {
			upper = { score: scoreOf(above) };
			lower = { score: scoreOf(below) };
		} else if (below !== undefined) {
			upper = { score: scoreOf(below) };
		} else if (above !== undefined) {
			lower = { score: scoreOf(above) };
		}

		const parts = this.scoreParts(task, domainDefs);
		const result = calculateBoost({
			task,
			upper,
			lower,
			baseValue: parts.baseValue,
			effortFactor: parts.effortFactor,
			energyFactor: parts.energyFactor,
		});

		await writeBoost(this.app, task, this.resolveFile(task), result.boost);
		this.store.invalidateFile(task.filePath);
		this.refresh();
	}

	/** Drag&drop на карточку: порядок в группе; между квадрантами — ещё и ручной квадрант (§5.6). */
	private async dropTask(draggedId: string, target: Task, before: boolean): Promise<void> {
		if (this.isFilterActive()) return;
		const dragged = this.tasks.find((candidate) => candidate.id === draggedId);
		if (dragged === undefined || dragged.id === target.id) return;
		// При группировке по доменам перенос между доменами запрещён (§5.17 п. 2).
		if (this.state.groupByDomain && dragged.domain !== target.domain) return;

		this.enableManualMode();

		const crossQuadrant = this.state.showQuadrants && dragged.quadrant !== target.quadrant;
		if (crossQuadrant) await this.setQuadrant(dragged, target.quadrant);

		const quadrant = crossQuadrant ? target.quadrant : dragged.quadrant;
		const group = this.visualGroup(dragged, quadrant, target.domain).filter(
			(candidate) => candidate.id !== dragged.id,
		);
		const index = group.findIndex((candidate) => candidate.id === target.id);
		if (index === -1) return;
		const insertAt = before ? index : index + 1;
		await this.writePosition(dragged, group[insertAt - 1], group[insertAt]);
	}

	/** Drag&drop на тело квадранта: ручной квадрант + ручной режим, boost не меняется (§5.6 п. 2). */
	private async dropToQuadrant(draggedId: string, quadrant: Quadrant): Promise<void> {
		if (this.isFilterActive()) return;
		const dragged = this.tasks.find((candidate) => candidate.id === draggedId);
		if (dragged === undefined || dragged.quadrant === quadrant) return;
		this.enableManualMode();
		await this.setQuadrant(dragged, quadrant);
	}

	/** Сбрасывает ручные поправки: boost и ручные квадранты активных задач (§5.6 п. 4). */
	private async resetManualOrder(): Promise<void> {
		const tasks = this.tasks.filter(
			(task) =>
				(task.status === 'todo' || task.status === 'doing') &&
				((task.boost ?? 0) !== 0 || task.manualQuadrant !== undefined),
		);
		for (const task of tasks) {
			if ((task.boost ?? 0) !== 0) {
				await resetBoost(this.app, task, this.resolveFile(task));
			}
			if (task.manualQuadrant !== undefined) {
				await this.setQuadrant(task, 'auto');
			}
			this.store.invalidateFile(task.filePath);
		}
		this.refresh();
		new Notice(t('notice.order-reset'));
	}

	private async doResetBoost(task: Task): Promise<void> {
		await resetBoost(this.app, task, this.resolveFile(task));
		this.store.invalidateFile(task.filePath);
		this.refresh();
	}

	/* ------------------------------------------------------------------ */
	/* Формы                                                              */
	/* ------------------------------------------------------------------ */

	private openEditForm(task: Task): void {
		this.closeMenu();
		openEditForm({
			app: this.app,
			settings: this.settings,
			task,
			...this.writeOptions(),
		});
	}

	private openCreateForm(): void {
		this.closeMenu();
		openTaskForm({
			app: this.app,
			settings: this.settings,
			domains: collectDomains(this.app, this.settings),
			listFiles: collectListFiles(this.app, this.settings),
			...this.writeOptions(),
			onSubmit: () => {
				this.store.invalidateAll();
				this.refresh();
			},
			onAdd: (kind, value, domain) => this.addDictionaryValue(kind, value, domain),
		});
	}

	/** «+» в форме создания: значение сразу попадает в настройки/домены (§7.10). */
	private async addDictionaryValue(
		kind: TaskFormAddKind,
		value: TaskFormAddValue,
		domain?: string,
	): Promise<void> {
		if (kind === 'domain' && typeof value === 'string') {
			await ensureDomainFolder(this.app, this.settings, value);
			this.store.invalidateAll();
		} else if (kind === 'subdomain' && domain && typeof value === 'string') {
			await addSubdomainToDomain(this.app, this.settings, domain, value);
			this.store.invalidateAll();
		} else if (kind === 'priority' || kind === 'energy') {
			if (typeof value !== 'string') addDictionaryEntry(this.settings, kind, value);
		}
		this.persist?.();
	}
}
