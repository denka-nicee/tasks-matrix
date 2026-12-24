/**
 * Независимые проверки T032 (тестировщик): пробелы поверх dashboard-filter.test.ts —
 * переключение вкладки/режима в виде, повторное открытие, completedRenderer,
 * значения вне словаря по каждому словарю, гарды move/dropTask без записи.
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

import { renderDashboard, resolveEffectiveFilter } from '../src/view/render.js';
import { TaskMatrixView } from '../src/view/task-matrix-view.js';
import { TaskStore } from '../src/data/task-store.js';
import { EMPTY_FILTER } from '../src/view/filter.js';
import { initialViewState } from '../src/view/state.js';
import { DEFAULT_SETTINGS } from '../src/model/defaults.js';
import { setLocale, t } from '../src/i18n/index.js';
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
) {
	return initialViewState({
		view: { showQuadrants, groupByDomain, activeTab, manualOrder: true },
	});
}

const dicts = {
	priorities: [{ id: 'high', label: 'Высокий' }],
	energies: [{ id: 'low', label: 'Низкая' }],
	domains: [{ id: 'Work', label: 'Work' }],
};

beforeEach(() => {
	setLocale('ru');
	document.body.replaceChildren();
});

describe('resolveEffectiveFilter: значение вне словаря (§5.3 п.7)', () => {
	it('домен и энергия вне словаря отбрасываются; в словаре — остаются', () => {
		const eff = resolveEffectiveFilter(
			{ ...EMPTY_FILTER, domain: ['Gone'], energy: ['gone'], priority: ['high'] },
			dicts,
		);
		expect(eff.domain).toEqual([]);
		expect(eff.energy).toEqual([]);
		expect(eff.priority).toEqual(['high']);
	});

	it('словарь не задан (undefined) → значения не отсекаются', () => {
		const eff = resolveEffectiveFilter({ ...EMPTY_FILTER, domain: ['Gone'] }, {});
		expect(eff.domain).toEqual(['Gone']);
	});

	it('частично известные значения: остаются только id из словаря', () => {
		const eff = resolveEffectiveFilter(
			{ ...EMPTY_FILTER, priority: ['high', 'gone'], domain: ['Work', 'Gone'] },
			dicts,
		);
		expect(eff.priority).toEqual(['high']);
		expect(eff.domain).toEqual(['Work']);
	});

	it('диапазоны due/effort словарём не затрагиваются', () => {
		const eff = resolveEffectiveFilter(
			{
				...EMPTY_FILTER,
				dueFrom: '2026-12-01',
				dueTo: '2026-12-31',
				effortMin: '15m',
				effortMax: '1h',
			},
			dicts,
		);
		expect(eff.dueFrom).toBe('2026-12-01');
		expect(eff.dueTo).toBe('2026-12-31');
		expect(eff.effortMin).toBe('15m');
		expect(eff.effortMax).toBe('1h');
	});

	it('рендер: домен вне словаря не пустит список и не покажет бейдж', () => {
		const container = document.createElement('div');
		renderDashboard(container, {
			tasks: allTasks,
			state: stateOf(true, false),
			hasRoot: true,
			filter: { ...EMPTY_FILTER, domain: ['Gone'] },
			...dicts,
		});
		expect(container.querySelectorAll('.task-matrix-card')).toHaveLength(3);
		expect(container.querySelector('.task-matrix-filter-count')).toBeNull();
		expect(container.querySelector('.task-matrix-empty--no-results')).toBeNull();
	});
});

describe('completedRenderer получает отфильтрованные задачи (§5.3.1)', () => {
	it('рендерер вызван со списком после фильтра', () => {
		const seen: string[][] = [];
		const container = document.createElement('div');
		renderDashboard(container, {
			tasks: allTasks,
			state: stateOf(true, false, 'completed'),
			hasRoot: true,
			filter: { ...EMPTY_FILTER, query: 'отчёт' },
			...dicts,
			completedRenderer: (_content, tasks) => {
				seen.push(tasks.map((task) => task.id));
			},
		});
		expect(seen).toHaveLength(1);
		expect(seen[0]).toContain(oldDone.id);
		expect(seen[0]).not.toContain(letterQ1.id);
	});

	it('фильтр опустошил «Завершённые» → «Ничего не найдено», рендерер не вызван', () => {
		const renderer = vi.fn();
		const container = document.createElement('div');
		renderDashboard(container, {
			tasks: allTasks,
			state: stateOf(true, false, 'completed'),
			hasRoot: true,
			filter: { ...EMPTY_FILTER, query: 'несуществующее' },
			...dicts,
			completedRenderer: renderer,
			onFilterReset: vi.fn(),
		});
		expect(renderer).not.toHaveBeenCalled();
		expect(container.querySelector('.task-matrix-empty--no-results')?.textContent).toContain(
			'Ничего не найдено',
		);
	});
});

function flush(): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, 0));
}

async function openViewWith(tasks: Task[]) {
	const app = new App();
	const file = new (TFile as unknown as new (path: string) => TFile)('Tasks/Work/Report.md');
	const vault = app.vault as unknown as {
		getAbstractFileByPath: (path: string) => unknown;
		getAllLoadedFiles: () => TFile[];
	};
	vault.getAbstractFileByPath = () => file;
	vault.getAllLoadedFiles = () => [file];
	const processFrontMatter = vi.fn(async (): Promise<void> => undefined);
	(app as unknown as { fileManager: unknown }).fileManager = { processFrontMatter };
	const store = new TaskStore();
	vi.spyOn(store, 'buildTasks').mockResolvedValue(tasks);
	const settings: TaskMatrixSettings = {
		...structuredClone(DEFAULT_SETTINGS),
		tasksRoot: 'Tasks',
		locale: 'ru',
		view: { showQuadrants: true, groupByDomain: false, activeTab: 'active', manualOrder: true },
	};
	const view = new TaskMatrixView({ app } as unknown as WorkspaceLeaf, settings, store);
	await (view as unknown as { onOpen: () => Promise<void> }).onOpen();
	return { view, settings, processFrontMatter };
}

async function typeSearch(view: TaskMatrixView, query: string): Promise<void> {
	const input = view.contentEl.querySelector<HTMLInputElement>('.task-matrix-search-input')!;
	input.value = query;
	input.dispatchEvent(new Event('input', { bubbles: true }));
	await flush();
	await flush();
}

describe('вид: фильтр переживает переключения, сбрасывается при открытии (§5.4)', () => {
	it('переключение вкладки сохраняет запрос и фильтрует завершённые', async () => {
		const { view } = await openViewWith(allTasks);
		await typeSearch(view, 'отчёт');
		view.setTab('completed');
		await flush();
		await flush();
		const input = view.contentEl.querySelector<HTMLInputElement>('.task-matrix-search-input')!;
		expect(input.value).toBe('отчёт');
		const cards = view.contentEl.querySelectorAll('.task-matrix-card');
		expect(cards).toHaveLength(1);
		expect(cards[0]?.textContent).toContain('Старый отчёт');
	});

	it('переключение режима матрица→список сохраняет запрос', async () => {
		const { view } = await openViewWith([reportQ1, letterQ1]);
		await typeSearch(view, 'отчёт');
		const listBtn = Array.from(view.contentEl.querySelectorAll('button')).find(
			(btn) => btn.textContent === t('panel.mode.list'),
		)!;
		expect(listBtn).toBeTruthy();
		listBtn.click();
		await flush();
		await flush();
		const input = view.contentEl.querySelector<HTMLInputElement>('.task-matrix-search-input')!;
		expect(input.value).toBe('отчёт');
		expect(view.contentEl.querySelectorAll('.task-matrix-card')).toHaveLength(1);
	});

	it('повторное onOpen (переоткрытие вида) сбрасывает фильтр', async () => {
		const { view } = await openViewWith([reportQ1, letterQ1]);
		await typeSearch(view, 'отчёт');
		expect(view.contentEl.querySelectorAll('.task-matrix-card')).toHaveLength(1);
		await (view as unknown as { onOpen: () => Promise<void> }).onOpen();
		const input = view.contentEl.querySelector<HTMLInputElement>('.task-matrix-search-input')!;
		expect(input.value).toBe('');
		expect(view.contentEl.querySelectorAll('.task-matrix-card')).toHaveLength(2);
	});

	it('move/dropTask при активном фильтре ничего не пишут в файлы', async () => {
		const { view, processFrontMatter } = await openViewWith([reportQ1, letterQ1]);
		await typeSearch(view, 'отчёт');
		const internals = view as unknown as {
			move: (task: Task, dir: -1 | 1) => Promise<void>;
			dropTask: (id: string, target: Task, before: boolean) => Promise<void>;
		};
		await internals.move(reportQ1, -1);
		await internals.dropTask(reportQ1.id, letterQ1, true);
		expect(processFrontMatter).not.toHaveBeenCalled();
	});
});
