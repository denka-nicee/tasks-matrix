/**
 * Вид `ItemView` дашборда Task Matrix (§6.5, §7.8, FR-14, NFR-7).
 *
 * - тип `task-matrix-view`, `getViewType()`/`getDisplayText()`/`getIcon()`;
 * - состояние переключателей/вкладки в `settings.view`;
 * - перерисовывается по сигналу `TaskStore` и по методу `refresh()`;
 * - все действия задачи идут через `task-menu.ts` и сохраняются точечно в файл
 *   (`writeNote`/`writeListItem`, `writeBoost`/`resetBoost`) с проверкой конфликта;
 * - вкладка «Завершённые» рендерится модулем `completed-tab.ts`;
 * - меню доступно с клавиатуры, по правому клику и long-press (мобильные).
 */

import { ItemView, Notice, TFile, type WorkspaceLeaf } from 'obsidian';

import { TaskStore } from '../data/task-store.js';
import type { Quadrant, Status, Task, TaskMatrixSettings } from '../model/types.js';
import { today } from '../core/dates.js';
import { scoreTask } from '../core/scoring.js';
import { writeNote } from '../data/write-note.js';
import { writeListItem } from '../data/write-list.js';
import {
	addSubdomainToDomain,
	collectDomains,
	collectListFiles,
	ensureDomainFolder,
} from '../data/domains-ops.js';
import { resetBoost, writeBoost, calculateBoost } from './reorder.js';
import { renderDashboard } from './render.js';
import { renderCompletedTab } from './completed-tab.js';
import { initialViewState, type ViewState } from './state.js';
import { renderTaskMenu, type TaskMenuActions } from '../ui/task-menu.js';
import { openTaskForm } from '../ui/task-form.js';
import { openEditForm } from '../ui/edit-form.js';
import { createDescriptionLoader, type DescriptionLoader } from '../ui/description.js';
import { bindEscapeClose, bindOutsideClose, focusFirst } from '../ui/a11y.js';import { addDictionaryEntry } from '../settings/dictionaries.js';
import { setLocale, t } from '../i18n/index.js';

/** Язык интерфейса по настройкам (§7.11). */
function resolveViewLocale(locale: 'auto' | 'en' | 'ru'): 'en' | 'ru' {
	if (locale === 'en') return 'en';
	if (locale === 'ru') return 'ru';
	return typeof navigator !== 'undefined' && navigator.language
		? navigator.language.toLowerCase().startsWith('ru')
			? 'ru'
			: 'en'
		: 'en';
}

function normalizeRoot(tasksRoot: string): string {
	return tasksRoot.replace(/^\/+|\/+$/g, '');
}

export class TaskMatrixView extends ItemView {
	private readonly settings: TaskMatrixSettings;
	private readonly store: TaskStore;
	private readonly persist?: () => void;
	private state: ViewState;
	private unsubscribe?: () => void;

	/** Задачи последней сборки — источник порядка для «Выше»/«Ниже». */
	private tasks: Task[] = [];
	private menuEl: HTMLElement | null = null;
	private menuCleanup: Array<() => void> = [];
	private descriptions?: DescriptionLoader;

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
		setLocale(resolveViewLocale(this.settings.locale));
		this.contentEl.classList.add('task-matrix-view');
		await this.render();
		this.unsubscribe = this.store.onUpdate(() => this.refresh());
	}

	protected async onClose(): Promise<void> {
		this.unsubscribe?.();
		this.unsubscribe = undefined;
		this.closeMenu();
	}

	/** Полная перерисовка вида (вызывается также извне при смене состояния). */
	refresh(): void {
		void this.render();
	}

	private async render(): Promise<void> {
		this.closeMenu();
		const tasks = await this.store.buildTasks(this.app, this.settings);
		this.tasks = tasks;

		renderDashboard(this.contentEl, {
			tasks,
			state: this.state,
			hasRoot: !!this.settings.tasksRoot,
			panelActions: {
				onToggleQuadrants: (checked) => {
					this.state.showQuadrants = checked;
					this.settings.view.showQuadrants = checked;
					this.persist?.();
					this.refresh();
				},
				onToggleGroupByDomain: (checked) => {
					this.state.groupByDomain = checked;
					this.settings.view.groupByDomain = checked;
					this.persist?.();
					this.refresh();
				},
				onTab: (tab) => this.setTab(tab),
				onAdd: () => this.openCreateForm(),
			},
			cardActions: {
				onToggle: (task) => void this.toggleStatus(task),
				onOpenLink: (task) => void this.openTaskTarget(task),
				onOpenSource: (task) => void this.openFile(task.filePath, task.line),
				onMenu: (task, anchor) => this.openMenu(task, anchor),
				onHover: (task, card) => this.loadDescription(task, card),
			},
			completedRenderer: (content) => {
				renderCompletedTab(content, this.app, tasks, this.state, {
					onReturnToWork: () => {
						this.store.invalidateAll();
						this.refresh();
					},
					onOpenLink: (task) => void this.openTaskTarget(task),
					onOpenSource: (task) => void this.openFile(task.filePath, task.line),
				});
			},
		});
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
	private resolveFile(task: Task): TFile {
		const existing = this.app.vault.getAbstractFileByPath(task.filePath);
		if (existing instanceof TFile) return existing;
		return {
			path: task.filePath,
			basename: (task.filePath.split('/').pop() ?? '').replace(/\.md$/, ''),
		} as unknown as TFile;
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

	/** Ненавязчивая отмена завершения: тост в активном окне (§7.13). */
	private showUndoToast(task: Task, previous: Status): void {
		const doc = this.contentEl.ownerDocument;
		const toast = doc.createElement('div');
		toast.className = 'task-matrix-toast';
		toast.setAttribute('role', 'status');
		const text = doc.createElement('span');
		text.textContent = `${t('notice.completed')}: ${task.displayTitle}`;
		const undo = doc.createElement('button');
		undo.className = 'task-matrix-toast-undo';
		undo.type = 'button';
		undo.textContent = t('notice.undo');
		undo.addEventListener('click', () => {
			toast.remove();
			void this.applyChanges(task, { status: previous });
		});
		toast.append(text, undo);
		doc.body.appendChild(toast);
		window.setTimeout(() => toast.remove(), 6000);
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

	/** Ленивое описание при наведении: один раз на карточку, с кэшем (§7.12). */
	private loadDescription(task: Task, card: HTMLElement): void {
		if (card.dataset.descriptionLoaded === 'true') return;
		card.dataset.descriptionLoaded = 'true';
		if (!this.descriptions) this.descriptions = createDescriptionLoader(this.app);
		const known = this.descriptions.peek(task.filePath);
		if (known !== undefined) {
			if (known !== '') card.title = known;
			return;
		}
		void this.descriptions.load(task.filePath).then((text) => {
			if (text) card.title = text;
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
			onSetPriority: (task, priority) => this.setPriority(task, priority),
			onSetQuadrant: (task, quadrant) => this.setQuadrant(task, quadrant),
			onMoveUp: (task) => this.move(task, -1),
			onMoveDown: (task) => this.move(task, 1),
			onResetBoost: (task) => this.doResetBoost(task),
			onToggleStatus: (task) => this.toggleStatus(task),
			onSetStatus: (task, status) => this.applyChanges(task, { status }),
			onReturnAuto: (task) => this.setQuadrant(task, 'auto'),
		};
	}

	private openMenu(task: Task, anchor: HTMLElement): void {
		this.closeMenu();
		const doc = this.contentEl.ownerDocument;
		const menu = renderTaskMenu(doc.body, task, this.settings.priorities, this.menuActions());
		menu.classList.add('task-matrix-menu--floating');

		// Позиционируем рядом с кнопкой, не выходя за окно.
		const rect = anchor.getBoundingClientRect();
		const width = 260;
		const viewportWidth = doc.documentElement.clientWidth;
		const viewportHeight = doc.documentElement.clientHeight;
		const left = Math.max(8, Math.min(rect.right - width, viewportWidth - width - 8));
		const top = Math.max(8, Math.min(rect.bottom + 4, viewportHeight - 340));
		menu.style.left = `${left}px`;
		menu.style.top = `${top}px`;
		menu.style.width = `${width}px`;

		this.menuEl = menu;
		this.menuCleanup.push(bindEscapeClose(menu, () => this.closeMenu()));
		this.menuCleanup.push(bindOutsideClose(menu, () => this.closeMenu(), doc));
		focusFirst(menu);
	}

	private closeMenu(): void {
		for (const cleanup of this.menuCleanup) cleanup();
		this.menuCleanup = [];
		this.menuEl?.remove();
		this.menuEl = null;
	}

	/* ------------------------------------------------------------------ */
	/* Ручной порядок                                                     */
	/* ------------------------------------------------------------------ */

	/** Визуальная группа задачи: активные задачи того же квадранта/домена. */
	private visualGroup(task: Task): Task[] {
		const active = this.tasks.filter(
			(candidate) => candidate.status === 'todo' || candidate.status === 'doing',
		);
		if (!this.state.showQuadrants) return active;
		const sameQuadrant = active.filter((candidate) => candidate.quadrant === task.quadrant);
		return this.state.groupByDomain
			? sameQuadrant.filter((candidate) => candidate.domain === task.domain)
			: sameQuadrant;
	}

	/**
	 * Оценка задачи по формуле §7.5 для расчёта `boost`.
	 * Веса домена/поддомена здесь не учитываются: в пределах группы они
	 * постоянны и взаимно сокращаются при упорядочивании.
	 * shortcut: cross-domain weights ignored in matrix-flat ordering, revisit
	 * if domain weights become non-zero and ordering must respect them exactly.
	 */
	private scoreParts(task: Task): { baseValue: number; effortFactor: number; energyFactor: number } {
		const { components } = scoreTask(
			{
				priority: task.priority,
				due: task.due,
				effort: task.effort,
				energy: task.energy,
				boost: 0,
				domainWeight: 0,
				subdomainWeight: 0,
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
		const group = this.visualGroup(task);
		const index = group.findIndex((candidate) => candidate.id === task.id);
		if (index === -1) return;

		const scoreOf = (candidate: Task): number => {
			const parts = this.scoreParts(candidate);
			return parts.baseValue + (candidate.boost ?? 0);
		};

		// После сдвига задача встаёт между соседями назначения:
		// «Выше» → выше текущего верхнего соседа; «Ниже» → ниже нижнего.
		// `targetScore` кодирует крайние случаи через одну непустую сторону.
		const above = direction === -1 ? group[index - 2] : group[index + 1];
		const below = direction === -1 ? group[index - 1] : group[index + 2];
		if (above === undefined && below === undefined) return;

		let upper: { score: number } | null = null;
		let lower: { score: number } | null = null;
		if (above !== undefined && below !== undefined) {
			upper = { score: scoreOf(above) };
			lower = { score: scoreOf(below) };
		} else if (below !== undefined) {
			// Выше всех: цель чуть выше текущего первого.
			upper = { score: scoreOf(below) };
		} else if (above !== undefined) {
			// Ниже всех: цель чуть ниже текущего последнего.
			lower = { score: scoreOf(above) };
		}

		const parts = this.scoreParts(task);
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
		kind: 'priority' | 'effort' | 'energy' | 'domain' | 'subdomain',
		value: string,
		domain?: string,
	): Promise<void> {
		if (kind === 'domain') {
			await ensureDomainFolder(this.app, this.settings, value);
			this.store.invalidateAll();
		} else if (kind === 'subdomain' && domain) {
			await addSubdomainToDomain(this.app, this.settings, domain, value);
			this.store.invalidateAll();
		} else if (kind !== 'subdomain') {
			addDictionaryEntry(this.settings, kind, value);
		}
		this.persist?.();
	}
}
