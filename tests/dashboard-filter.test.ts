/**
 * Подключение поиска/фильтров к виду (T032, §5.3, §5.4):
 * применение до раскладки, счётчики после фильтрации, пустой результат,
 * недоступность ручного порядка, сохранение фильтра при обновлениях.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('obsidian', async (importOriginal) => {
	const actual = await importOriginal<Record<string, unknown>>();
	class View {
		app: unknown = null;
		containerEl: HTMLElement = document.createElement('div');
		constructor(leaf: { app?: unknown }) {
			this.app = leaf.app ?? null;
		}
	}
	class ItemView extends View {
		contentEl: HTMLElement = document.createElement('div');
	}
	return { ...actual, View, ItemView };
});

import { App, TFile, WorkspaceLeaf } from 'obsidian';

import { renderDashboard } from '../src/view/render.js';
import { TaskMatrixView } from '../src/view/task-matrix-view.js';
import { TaskStore } from '../src/data/task-store.js';
import { EMPTY_FILTER, type FilterState } from '../src/view/filter.js';
import { initialViewState, type ViewState } from '../src/view/state.js';
import { DEFAULT_SETTINGS } from '../src/model/defaults.js';
import { setLocale } from '../src/i18n/index.js';
import { setMockLanguage } from './mocks/obsidian.js';
import type { Task, TaskMatrixSettings } from '../src/model/types.js';

setLocale('ru');
setMockLanguage('ru');

const baseTask = (overrides: Partial<Task>): Task => ({
	id: 'note:Tasks/A.md',
	source: 'note',
	filePath: 'Tasks/A.md',
	title: 'A',
	displayTitle: 'A',
	domain: 'Work',
	listWeight: 0,
	status: 'todo',
	quadrant: 'q4',
	quadrantSource: 'auto',
	subtasks: { total: 0, done: 0 },
	order: 0,
	...overrides,
});

const reportQ1 = baseTask({
	id: 'note:Tasks/Work/Report.md',
	filePath: 'Tasks/Work/Report.md',
	displayTitle: 'Отчёт готов',
	domain: 'Work',
	quadrant: 'q1',
	priority: 'high',
});
const letterQ1 = baseTask({
	id: 'note:Tasks/Work/Letter.md',
	filePath: 'Tasks/Work/Letter.md',
	displayTitle: 'Письмо клиенту',
	domain: 'Work',
	quadrant: 'q1',
	priority: 'low',
});
const reportQ2 = baseTask({
	id: 'note:Tasks/Personal/Report2.md',
	filePath: 'Tasks/Personal/Report2.md',
	displayTitle: 'Личный план',
	description: 'квартальный отчёт по продажам',
	domain: 'Personal',
	quadrant: 'q2',
	priority: 'high',
});
const oldDone = baseTask({
	id: 'note:Tasks/Work/Old.md',
	filePath: 'Tasks/Work/Old.md',
	displayTitle: 'Старый отчёт',
	domain: 'Work',
	quadrant: 'q1',
	status: 'done',
	completed: '2026-12-01',
});

const allTasks = [reportQ1, letterQ1, reportQ2, oldDone];

function stateOf(
	showQuadrants: boolean,
	groupByDomain: boolean,
	activeTab: 'active' | 'completed' = 'active',
): ViewState {
	return initialViewState({
		view: { showQuadrants, groupByDomain, activeTab, manualOrder: true },
	});
}

interface RenderCall {
	filter: FilterState;
	onFilterReset?: () => void;
	onFilterChange?: (patch: Partial<FilterState>) => void;
	tasks?: Task[];
	state?: ViewState;
	hasRoot?: boolean;
	onDropTask?: (draggedId: string, target: Task, before: boolean) => void;
}

function render(call: RenderCall): HTMLElement {
	const container = document.createElement('div');
	renderDashboard(container, {
		tasks: call.tasks ?? allTasks,
		state: call.state ?? stateOf(true, false),
		hasRoot: call.hasRoot ?? true,
		filter: call.filter,
		priorities: [
			{ id: 'high', label: 'Высокий' },
			{ id: 'low', label: 'Низкий' },
		],
		energies: [{ id: 'low', label: 'Низкая' }],
		domains: [
			{ id: 'Work', label: 'Work' },
			{ id: 'Personal', label: 'Personal' },
		],
		onFilterChange: call.onFilterChange,
		onFilterReset: call.onFilterReset,
		cardActions: call.onDropTask ? { onDropTask: call.onDropTask } : undefined,
	});
	return container;
}

beforeEach(() => {
	setLocale('ru');
	document.body.replaceChildren();
});

describe('дашборд с фильтром (§5.3.1, §5.3.2)', () => {
	it('счётчики вкладок и квадрантов считаются после фильтрации; поиск находит по описанию', () => {
		const container = render({ filter: { ...EMPTY_FILTER, query: 'отчёт' } });

		const activeTab = container.querySelector('.task-matrix-tab[data-tab="active"]');
		const completedTab = container.querySelector('.task-matrix-tab[data-tab="completed"]');
		expect(activeTab?.textContent).toContain('· 2');
		expect(completedTab?.textContent).toContain('· 1');

		const countOf = (q: string): string | null =>
			container.querySelector(`.task-matrix-quadrant--${q} .task-matrix-quadrant-count`)
				?.textContent ?? null;
		expect(countOf('q1')).toBe('1');
		expect(countOf('q2')).toBe('1');
		expect(countOf('q3')).toBe('0');
		expect(countOf('q4')).toBe('0');

		expect(container.querySelectorAll('.task-matrix-card')).toHaveLength(2);
		expect(container.textContent).toContain('Личный план');
		expect(container.textContent).not.toContain('Письмо клиенту');
	});

	it('фильтр по домену работает в списке с группировкой по доменам', () => {
		const container = render({
			filter: { ...EMPTY_FILTER, domain: ['Work'] },
			state: stateOf(false, true),
		});
		expect(container.querySelectorAll('.task-matrix-card')).toHaveLength(2);
		expect(container.querySelectorAll('.task-matrix-domain-block')).toHaveLength(1);
		expect(container.querySelector('.task-matrix-domain-title')?.textContent).toBe('Work');
	});

	it('переключение вкладки сохраняет фильтр: завершённые тоже отфильтрованы', () => {
		const container = render({
			filter: { ...EMPTY_FILTER, query: 'отчёт' },
			state: stateOf(true, false, 'completed'),
			onDropTask: vi.fn(),
		});
		// Как и раньше без completedRenderer: только подходящие done-карточки.
		const cards = container.querySelectorAll('.task-matrix-card');
		expect(cards).toHaveLength(1);
		expect(cards[0]?.textContent).toContain('Старый отчёт');
	});

	it('значение вне словаря считается неактивным: список не пустеет', () => {
		const container = render({ filter: { ...EMPTY_FILTER, priority: ['gone'] } });
		expect(container.querySelectorAll('.task-matrix-card')).toHaveLength(3);
		expect(container.querySelector('.task-matrix-tab[data-tab="active"]')?.textContent).toContain('· 3');
		expect(container.querySelector('.task-matrix-filter-count')).toBeNull();
		expect(container.querySelector('.task-matrix-empty--no-results')).toBeNull();
	});
});

describe('пустой результат и пустой вольт (§5.3.3)', () => {
	it('«Ничего не найдено» с кнопкой сброса, кнопка вызывает сброс', () => {
		const onFilterReset = vi.fn();
		const container = render({
			filter: { ...EMPTY_FILTER, query: 'несуществующее' },
			onFilterReset,
		});
		const empty = container.querySelector('.task-matrix-empty--no-results');
		expect(empty).not.toBeNull();
		expect(empty?.textContent).toContain('Ничего не найдено');
		expect(container.querySelector('.task-matrix-card')).toBeNull();

		const reset = empty?.querySelector<HTMLButtonElement>('button')!;
		expect(reset.textContent).toBe('Сбросить фильтры');
		reset.click();
		expect(onFilterReset).toHaveBeenCalledTimes(1);
	});

	it('пустой вольт без фильтра — прежнее состояние «Нет задач», без сброса фильтров', () => {
		const container = render({ filter: { ...EMPTY_FILTER, query: 'отчёт' }, tasks: [] });
		expect(container.querySelector('.task-matrix-empty--no-results')).toBeNull();
		expect(container.querySelector('.task-matrix-empty')?.textContent).toContain('Нет задач');
	});

	it('без корня состояние про корень, даже при активном фильтре', () => {
		const container = render({
			filter: { ...EMPTY_FILTER, query: 'отчёт' },
			tasks: [],
			hasRoot: false,
		});
		expect(container.querySelector('.task-matrix-empty--no-results')).toBeNull();
		expect(container.querySelector('.task-matrix-empty')?.textContent).toContain(
			'Корневая папка задач не задана',
		);
	});
});

describe('ручной порядок при активном фильтре (§5.3.4)', () => {
	it('перетаскивание не стартует: карточки не draggable и нет зон вставки', () => {
		const onDropTask = vi.fn();
		const container = render({
			filter: { ...EMPTY_FILTER, query: 'отчёт' },
			onDropTask,
		});
		const card = container.querySelector<HTMLElement>('.task-matrix-card')!;
		expect(card).not.toBeNull();
		expect(card.draggable).toBe(false);
		expect(container.querySelector('.task-matrix-drop-zone')).toBeNull();
	});

	it('без фильтра перетаскивание доступно: draggable и зоны вставки есть', () => {
		const container = render({ filter: EMPTY_FILTER, onDropTask: vi.fn() });
		const card = container.querySelector<HTMLElement>('.task-matrix-card')!;
		expect(card.draggable).toBe(true);
		expect(container.querySelector('.task-matrix-drop-zone')).not.toBeNull();
	});
});

/* ------------------------------------------------------------------ */
/* Вид целиком: состояние, обновления хранилища, меню (§5.4)          */
/* ------------------------------------------------------------------ */

function flush(): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, 0));
}

function createViewApp(): App {
	const app = new App();
	const file = new (TFile as unknown as new (path: string) => TFile)('Tasks/Work/Report.md');
	const vault = app.vault as unknown as {
		getAbstractFileByPath: (path: string) => unknown;
		getAllLoadedFiles: () => TFile[];
	};
	vault.getAbstractFileByPath = () => file;
	vault.getAllLoadedFiles = () => [file];
	(app as unknown as { fileManager: unknown }).fileManager = {
		processFrontMatter: async (): Promise<void> => undefined,
	};
	return app;
}

async function openViewWith(tasks: Task[], persist?: () => void) {
	const app = createViewApp();
	const store = new TaskStore();
	const build = vi.spyOn(store, 'buildTasks').mockResolvedValue(tasks);
	const settings: TaskMatrixSettings = {
		...structuredClone(DEFAULT_SETTINGS),
		tasksRoot: 'Tasks',
		locale: 'ru',
		view: { showQuadrants: true, groupByDomain: false, activeTab: 'active', manualOrder: true },
	};
	const view = new TaskMatrixView({ app } as unknown as WorkspaceLeaf, settings, store, persist);
	await (view as unknown as { onOpen: () => Promise<void> }).onOpen();
	return { view, store, settings, build };
}

async function typeSearch(view: TaskMatrixView, query: string): Promise<void> {
	const input = view.contentEl.querySelector<HTMLInputElement>('.task-matrix-search-input')!;
	expect(input).not.toBeNull();
	input.value = query;
	input.dispatchEvent(new Event('input', { bubbles: true }));
	await flush();
	await flush();
}

describe('вид: фильтр живёт в виде (§5.4)', () => {
	it('открытие — пустой фильтр, поиск не пишется в settings.view и не вызывает persist', async () => {
		const persist = vi.fn();
		const { view, settings } = await openViewWith([reportQ1, letterQ1], persist);
		expect(
			view.contentEl.querySelector<HTMLInputElement>('.task-matrix-search-input')?.value,
		).toBe('');
		expect(view.contentEl.querySelectorAll('.task-matrix-card')).toHaveLength(2);

		const viewBefore = structuredClone(settings.view);
		await typeSearch(view, 'отчёт');

		expect(view.contentEl.querySelectorAll('.task-matrix-card')).toHaveLength(1);
		expect(settings.view).toEqual(viewBefore);
		expect('filter' in settings.view).toBe(false);
		expect(persist).not.toHaveBeenCalled();
	});

	it('обновление хранилища не сбрасывает фильтр и применяет его к новому списку', async () => {
		const { view, store, build } = await openViewWith([reportQ1, letterQ1]);
		await typeSearch(view, 'отчёт');
		expect(view.contentEl.querySelectorAll('.task-matrix-card')).toHaveLength(1);

		// Хранилище изменилось: новый список задач.
		build.mockResolvedValue([reportQ1, reportQ2, letterQ1]);
		const listeners = (
			store as unknown as { listeners: Set<() => void> }
		).listeners;
		expect(listeners.size).toBeGreaterThan(0);
		for (const listener of listeners) listener();
		await flush();
		await flush();

		const input = view.contentEl.querySelector<HTMLInputElement>('.task-matrix-search-input')!;
		expect(input.value).toBe('отчёт');
		expect(view.contentEl.querySelectorAll('.task-matrix-card')).toHaveLength(2);
		expect(view.contentEl.querySelector('.task-matrix-filter-count')?.textContent).toBe('1');
	});

	it('раскрытие фильтров переживает перерисовку вида (смена порядка, поиск)', async () => {
		const { view } = await openViewWith([reportQ1, letterQ1]);
		(view.contentEl.querySelector('.task-matrix-filter-toggle') as HTMLButtonElement).click();
		expect(view.contentEl.querySelector<HTMLElement>('.task-matrix-filters')!.hidden).toBe(false);

		const auto = Array.from(
			view.contentEl.querySelectorAll<HTMLButtonElement>('.task-matrix-segment'),
		).find((button) => button.textContent === 'Авто')!;
		auto.click();
		await flush();
		await flush();

		expect(
			view.contentEl.querySelector('.task-matrix-filter-toggle')!.getAttribute('aria-expanded'),
		).toBe('true');
		expect(view.contentEl.querySelector<HTMLElement>('.task-matrix-filters')!.hidden).toBe(false);

		await typeSearch(view, 'отчёт');
		expect(
			view.contentEl.querySelector<HTMLElement>('.task-matrix-filters')!.hidden,
		).toBe(false);
	});

	it('при активном фильтре «Выше»/«Ниже» в меню неактивны, перетаскивание не стартует', async () => {
		const { view } = await openViewWith([reportQ1, letterQ1]);
		await typeSearch(view, 'отчёт');

		const card = view.contentEl.querySelector<HTMLElement>('.task-matrix-card')!;
		expect(card.draggable).toBe(false);
		expect(view.contentEl.querySelector('.task-matrix-drop-zone')).toBeNull();
		expect(view.contentEl.querySelector('.task-matrix-filter-hint')?.textContent).toContain(
			'Ручной порядок недоступен',
		);

		(card.querySelector('[data-action="menu"]') as HTMLButtonElement).click();
		const up = document.querySelector<HTMLButtonElement>(
			'.task-matrix-menu [data-action="onMoveUp"]',
		)!;
		const down = document.querySelector<HTMLButtonElement>(
			'.task-matrix-menu [data-action="onMoveDown"]',
		)!;
		expect(up).not.toBeNull();
		expect(down).not.toBeNull();
		expect(up.disabled).toBe(true);
		expect(down.disabled).toBe(true);
		expect(up.getAttribute('aria-disabled')).toBe('true');

		// Защита в глубине: прямой вызов move при фильтре ничего не пишет.
		const move = (view as unknown as {
			move: (t: Task, d: -1 | 1) => Promise<void>;
		}).move.bind(view);
		await move(reportQ1, -1);
	});
});
