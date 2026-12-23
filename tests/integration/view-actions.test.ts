/**
 * Связка вида и записи (T019): действия карточки сохраняются в файл,
 * а не только меняют память (§7.8, §7.9, FR-14, FR-15).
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

import { TaskMatrixView } from '../../src/view/task-matrix-view.js';
import { TaskStore } from '../../src/data/task-store.js';
import { DEFAULT_SETTINGS } from '../../src/model/defaults.js';
import { setLocale } from '../../src/i18n/index.js';
import type { Task, TaskMatrixSettings } from '../../src/model/types.js';

setLocale('en');

interface FrontmatterWrite {
	status?: string;
	completed?: string;
	priority?: string;
	quadrant?: string;
	boost?: number;
}

const task: Task = {
	id: 'note:Tasks/Work/A.md',
	source: 'note',
	filePath: 'Tasks/Work/A.md',
	title: 'A',
	displayTitle: 'A',
	domain: 'Work',
	listWeight: 0,
	status: 'todo',
	quadrant: 'q1',
	quadrantSource: 'auto',
	subtasks: { total: 0, done: 0 },
	order: 0,
};

const settings: TaskMatrixSettings = {
	...DEFAULT_SETTINGS,
	tasksRoot: 'Tasks',
	view: { showQuadrants: true, groupByDomain: false, activeTab: 'active', manualOrder: true },
};

function createApp(): { app: App; writes: FrontmatterWrite[] } {
	const app = new App();
	const file = new (TFile as unknown as new (path: string) => TFile)('Tasks/Work/A.md');
	const vault = app.vault as unknown as {
		getAbstractFileByPath: (path: string) => unknown;
		getAllLoadedFiles: () => TFile[];
	};
	vault.getAbstractFileByPath = () => file;
	vault.getAllLoadedFiles = () => [file];
	const writes: FrontmatterWrite[] = [];
	(app as unknown as { fileManager: unknown }).fileManager = {
		processFrontMatter: async (
			_target: TFile,
			callback: (fm: Record<string, unknown>) => void,
		): Promise<void> => {
			const fm: Record<string, unknown> = { ...writes[writes.length - 1] };
			callback(fm);
			writes.push(fm as FrontmatterWrite);
		},
	};
	return { app, writes };
}

async function openView(
	app: App,
	persist?: () => void,
	taskOverride?: Task,
): Promise<{ view: TaskMatrixView; store: TaskStore }> {
	const store = new TaskStore();
	vi.spyOn(store, 'buildTasks').mockResolvedValue([
		{ ...(taskOverride ?? task), subtasks: { total: 0, done: 0 } },
	]);
	const leaf = { app } as unknown as WorkspaceLeaf;
	const view = new TaskMatrixView(leaf, structuredClone(settings), store, persist);
	await (view as unknown as { onOpen: () => Promise<void> }).onOpen();
	return { view, store };
}

function flush(): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, 0));
}

describe('вид — действия сохраняются в файл (T019)', () => {
	beforeEach(() => {
		document.body.replaceChildren();
	});

	it('чекбокс карточки пишет status: done и дату завершения', async () => {
		const { app, writes } = createApp();
		const { view } = await openView(app);

		const checkbox = view.contentEl.querySelector('.task-matrix-checkbox') as HTMLInputElement;
		expect(checkbox).not.toBeNull();
		checkbox.checked = true;
		checkbox.dispatchEvent(new Event('change'));
		await flush();

		expect(writes).toHaveLength(1);
		expect(writes[0]?.status).toBe('done');
		expect(writes[0]?.completed).toMatch(/^\d{4}-\d{2}-\d{2}$/);
	});

	it('меню: смена приоритета пишет priority', async () => {
		const { app, writes } = createApp();
		const { view } = await openView(app);

		const menuButton = view.contentEl.querySelector('[data-action="menu"]') as HTMLButtonElement;
		menuButton.click();
		const select = document.querySelector(
			'.task-matrix-menu select[data-action="set-priority"]',
		) as HTMLSelectElement;
		expect(select).not.toBeNull();

		select.value = 'high';
		select.dispatchEvent(new Event('change'));
		await flush();

		expect(writes).toHaveLength(1);
		expect(writes[0]?.priority).toBe('high');
	});

	it('меню: ручной квадрант и «Авто» пишут/снимают quadrant', async () => {
		const { app, writes } = createApp();
		const { view } = await openView(app);

		(view.contentEl.querySelector('[data-action="menu"]') as HTMLButtonElement).click();
		const select = document.querySelector(
			'.task-matrix-menu select[data-action="set-quadrant"]',
		) as HTMLSelectElement;
		select.value = 'q3';
		select.dispatchEvent(new Event('change'));
		await flush();
		expect(writes[0]?.quadrant).toBe('q3');

		(view.contentEl.querySelector('[data-action="menu"]') as HTMLButtonElement).click();
		const autoSelect = document.querySelector(
			'.task-matrix-menu select[data-action="set-quadrant"]',
		) as HTMLSelectElement;
		autoSelect.value = 'auto';
		autoSelect.dispatchEvent(new Event('change'));
		await flush();
		expect(writes[1] && 'quadrant' in writes[1] ? writes[1].quadrant : undefined).toBeUndefined();
	});

	it('Escape и клик вне закрывают меню', async () => {
		const { app } = createApp();
		const { view } = await openView(app);

		(view.contentEl.querySelector('[data-action="menu"]') as HTMLButtonElement).click();
		expect(document.querySelector('.task-matrix-menu')).not.toBeNull();

		document.querySelector('.task-matrix-menu')!
			.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		expect(document.querySelector('.task-matrix-menu')).toBeNull();
	});
});

/* ------------------------------------------------------------------ */
/* Ручной порядок и конфликт (T019): проверяем, что «Выше»/«Ниже»      */
/* действительно ставят задачу выше/ниже соседа, а не только пишут поле. */
/* ------------------------------------------------------------------ */

/** Для score = baseValue + boost: effortExponent 0, energyStrength 0 (§7.5). */
const orderSettings: TaskMatrixSettings = {
	...settings,
	scoring: { ...settings.scoring, effortExponent: 0, energyStrength: 0 },
	view: { showQuadrants: false, groupByDomain: false, activeTab: 'active', manualOrder: true },
};

function orderedTask(title: string, priority: string): Task {
	return {
		...task,
		id: `note:Tasks/Work/${title}.md`,
		filePath: `Tasks/Work/${title}.md`,
		title,
		displayTitle: title,
		priority,
	};
}

const PRIORITY_SCORE: Record<string, number> = { high: 20, medium: 12, low: 5, none: 0 };

async function openOrderedView(app: App, tasks: Task[]): Promise<TaskMatrixView> {
	const store = new TaskStore();
	vi.spyOn(store, 'buildTasks').mockResolvedValue(tasks);
	const view = new TaskMatrixView({ app } as unknown as WorkspaceLeaf, orderSettings, store);
	await (view as unknown as { onOpen: () => Promise<void> }).onOpen();
	return view;
}

async function clickMenuAction(
	view: TaskMatrixView,
	title: string,
	action: string,
): Promise<void> {
	const cards = Array.from(view.contentEl.querySelectorAll('.task-matrix-card'));
	const card = cards.find((c) => c.getAttribute('data-id') === `note:Tasks/Work/${title}.md`)!;
	(card.querySelector('[data-action="menu"]') as HTMLButtonElement).click();
	const item = document.querySelector(
		`.task-matrix-menu [data-action="${action}"]`,
	) as HTMLButtonElement;
	expect(item).not.toBeNull();
	item.click();
	await flush();
}

describe('вид — ручной порядок (T019, FR-10/FR-14)', () => {
	beforeEach(() => {
		document.body.replaceChildren();
	});

	it('«Ниже» ставит задачу ниже нижнего соседа', async () => {
		const { app, writes } = createApp();
		const view = await openOrderedView(app, [
			orderedTask('A', 'high'),
			orderedTask('B', 'medium'),
			orderedTask('C', 'low'),
		]);

		await clickMenuAction(view, 'B', 'onMoveDown');

		expect(writes).toHaveLength(1);
		const boost = Number(writes[0]?.boost);
		// B (base 12) должна оказаться ниже C (base 5): 12 + boost < 5.
		expect(12 + boost).toBeLessThan(PRIORITY_SCORE.low!);
	});

	it('«Выше» ставит задачу выше верхнего соседа', async () => {
		const { app, writes } = createApp();
		const view = await openOrderedView(app, [
			orderedTask('A', 'high'),
			orderedTask('B', 'medium'),
			orderedTask('C', 'low'),
		]);

		await clickMenuAction(view, 'B', 'onMoveUp');

		expect(writes).toHaveLength(1);
		const boost = Number(writes[0]?.boost);
		// B (base 12) должна оказаться выше A (base 20): 12 + boost > 20.
		expect(12 + boost).toBeGreaterThan(PRIORITY_SCORE.high!);
	});

	it('середина группы: сдвиг ставит задачу между соседями назначения (midpoint)', async () => {
		const { app, writes } = createApp();
		const view = await openOrderedView(app, [
			orderedTask('A', 'high'), // 20
			orderedTask('B', 'medium'), // 12
			orderedTask('C', 'low'), // 5
			orderedTask('D', 'none'), // 0
		]);

		// B вниз → между C (5) и D (0): 0 < 12 + boost < 5.
		await clickMenuAction(view, 'B', 'onMoveDown');
		expect(writes).toHaveLength(1);
		const downBoost = Number(writes[0]?.boost);
		expect(12 + downBoost).toBeGreaterThan(PRIORITY_SCORE.none!);
		expect(12 + downBoost).toBeLessThan(PRIORITY_SCORE.low!);

		// C вверх → между A (20) и B (12): 12 < 5 + boost < 20.
		writes.length = 0;
		await clickMenuAction(view, 'C', 'onMoveUp');
		expect(writes).toHaveLength(1);
		const upBoost = Number(writes[0]?.boost);
		expect(5 + upBoost).toBeGreaterThan(PRIORITY_SCORE.medium!);
		expect(5 + upBoost).toBeLessThan(PRIORITY_SCORE.high!);
	});

	it('«Сброс boost» удаляет поле', async () => {
		const { app, writes } = createApp();
		const view = await openOrderedView(app, [
			{ ...orderedTask('B', 'medium'), boost: 7 },
		]);

		await clickMenuAction(view, 'B', 'onResetBoost');

		expect(writes).toHaveLength(1);
		expect('boost' in (writes[0] ?? {})).toBe(false);
	});

	it('конфликт (файла нет) — Notice без записи', async () => {
		const { app } = createApp();
		const store = new TaskStore();
		vi.spyOn(store, 'buildTasks').mockResolvedValue([
			{ ...orderedTask('B', 'medium'), filePath: 'Tasks/Work/Gone.md' },
		]);
		const view = new TaskMatrixView({ app } as unknown as WorkspaceLeaf, orderSettings, store);
		await (view as unknown as { onOpen: () => Promise<void> }).onOpen();

		// Файла в хранилище нет → writeNote должен показать Notice и не писать.
		(app.vault as unknown as { getAbstractFileByPath: () => unknown })
			.getAbstractFileByPath = () => null;
		let writeCalls = 0;
		(app as unknown as { fileManager: unknown }).fileManager = {
			processFrontMatter: async (): Promise<void> => {
				writeCalls += 1;
			},
		};

		const checkbox = view.contentEl.querySelector('.task-matrix-checkbox') as HTMLInputElement;
		checkbox.checked = true;
		checkbox.dispatchEvent(new Event('change'));
		await flush();

		expect(writeCalls).toBe(0);
	});
});

describe('вид — состояние и «+» в форме (FR-11, FR-16)', () => {
	beforeEach(() => {
		document.body.replaceChildren();
	});

	it('переключатели и вкладки сохраняются через persist', async () => {
		const { app } = createApp();
		const persist = vi.fn();
		const { view } = await openView(app, persist);

		const listSegment = Array.from(
			view.contentEl.querySelectorAll('.task-matrix-segment'),
		).find((el) => el.textContent === 'List') as HTMLButtonElement;
		listSegment.click();
		expect(persist).toHaveBeenCalledTimes(1);

		const completedTab = view.contentEl.querySelector(
			'.task-matrix-tab[data-tab="completed"]',
		) as HTMLButtonElement;
		completedTab.click();
		expect(persist).toHaveBeenCalledTimes(2);
	});

	it('«+» у приоритета открывает модал словаря, добавляет значение с весом и сохраняет настройки', async () => {
		const { app } = createApp();
		const persist = vi.fn();
		const { view } = await openView(app, persist);

		(view.contentEl.querySelector('.task-matrix-button-add') as HTMLButtonElement).click();
		const form = document.querySelector('.task-matrix-form')!;
		expect(form).not.toBeNull();

		const priorityField = Array.from(form.querySelectorAll('.task-matrix-form-field')).find(
			(field) => field.querySelector('.task-matrix-form-priority-select') !== null,
		)!;
		const addButton = priorityField.querySelector('.task-matrix-form-add') as HTMLButtonElement;
		addButton.click();

		expect(document.querySelector('.task-matrix-dictionary-modal')).not.toBeNull();
		(document.getElementById('task-matrix-dictionary-priorities-label') as HTMLInputElement).value =
			'Urgent';
		(document.getElementById('task-matrix-dictionary-priorities-value') as HTMLInputElement).value =
			'30';
		(document.querySelector('.task-matrix-modal-submit') as HTMLButtonElement).click();
		await flush();

		const select = priorityField.querySelector(
			'.task-matrix-form-priority-select',
		) as HTMLSelectElement;
		const option = Array.from(select.options).find((candidate) => candidate.value === 'urgent');
		expect(option).toBeDefined();
		expect(option?.textContent).toBe('Urgent');
		expect(select.value).toBe('urgent');
		expect(persist).toHaveBeenCalled();
		form.remove();
	});

	it('чип приоритета открывает быстрый выбор и пишет priority', async () => {
		const { app, writes } = createApp();
		const { view } = await openView(app, undefined, { ...task, priority: 'high' });

		const chip = view.contentEl.querySelector('[data-action="priority"]') as HTMLButtonElement;
		expect(chip).not.toBeNull();
		chip.click();

		const option = document.querySelector('[data-priority="medium"]') as HTMLButtonElement;
		expect(option).not.toBeNull();
		option.click();
		await flush();

		expect(writes).toHaveLength(1);
		expect(writes[0]?.priority).toBe('medium');
	});

	it('drag&drop включает ручной порядок и пишет boost', async () => {
		const { app, writes } = createApp();
		const view = await openOrderedView(app, [
			orderedTask('A', 'high'),
			orderedTask('B', 'medium'),
			orderedTask('C', 'low'),
		]);
		const tasks = (view as unknown as { tasks: Task[] }).tasks;
		const b = tasks.find((task) => task.displayTitle === 'B')!;
		const c = tasks.find((task) => task.displayTitle === 'C')!;

		(view as unknown as { state: { manualOrder: boolean } }).state.manualOrder = false;
		await (view as unknown as { dropTask: (id: string, target: Task, before: boolean) => Promise<void> }).dropTask(
			b.id,
			c,
			true,
		);
		await flush();

		expect((view as unknown as { state: { manualOrder: boolean } }).state.manualOrder).toBe(true);
		expect(writes).toHaveLength(1);
		expect(typeof writes[0]?.boost).toBe('number');
	});

	it('Escape в оверлее ввода отменяет добавление', async () => {
		const { app } = createApp();
		const persist = vi.fn();
		const { view } = await openView(app, persist);

		(view.contentEl.querySelector('.task-matrix-button-add') as HTMLButtonElement).click();
		const form = document.querySelector('.task-matrix-form')!;
		const priorityField = Array.from(form.querySelectorAll('.task-matrix-form-field')).find(
			(field) => field.querySelector('.task-matrix-form-priority-select') !== null,
		)!;
		(priorityField.querySelector('.task-matrix-form-add') as HTMLButtonElement).click();

		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		await flush();

		const select = priorityField.querySelector(
			'.task-matrix-form-priority-select',
		) as HTMLSelectElement;
		expect(Array.from(select.options).some((option) => option.value === 'urgent')).toBe(false);
		expect(persist).not.toHaveBeenCalled();
		form.remove();
	});

	it('источник пункта списка открывается на его строке (FR-13)', async () => {
		const { app } = createApp();
		const openFile = vi.fn().mockResolvedValue(undefined);
		(app.workspace as unknown as { getLeaf: () => unknown }).getLeaf = () => ({ openFile });
		const listTask: Task = {
			...task,
			id: 'list:Tasks/Work/L.md#3',
			source: 'list',
			filePath: 'Tasks/Work/L.md',
			line: 3,
			itemId: 'tm-12345678',
		};
		const { view } = await openView(app, undefined, listTask);

		(view.contentEl.querySelector('[data-action="open-source"]') as HTMLButtonElement).click();
		await flush();

		expect(openFile).toHaveBeenCalledTimes(1);
		expect(openFile.mock.calls[0]?.[1]).toEqual({ eState: { line: 3 } });
	});

	it('меню «Источник» тоже открывает пункт на строке (D13)', async () => {
		const { app } = createApp();
		const openFile = vi.fn().mockResolvedValue(undefined);
		(app.workspace as unknown as { getLeaf: () => unknown }).getLeaf = () => ({ openFile });
		const listTask: Task = {
			...task,
			id: 'list:Tasks/Work/L.md#5',
			source: 'list',
			filePath: 'Tasks/Work/L.md',
			line: 5,
			itemId: 'tm-87654321',
		};
		const { view } = await openView(app, undefined, listTask);

		(view.contentEl.querySelector('[data-action="menu"]') as HTMLButtonElement).click();
		const sourceItem = document.querySelector(
			'.task-matrix-menu [data-action="onOpenSource"]',
		) as HTMLButtonElement;
		expect(sourceItem).not.toBeNull();
		sourceItem.click();
		await flush();

		expect(openFile).toHaveBeenCalledTimes(1);
		expect(openFile.mock.calls[0]?.[1]).toEqual({ eState: { line: 5 } });
	});
});
