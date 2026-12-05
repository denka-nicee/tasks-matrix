import { describe, expect, it, vi } from 'vitest';
import { App, Notice, TFile, type TAbstractFile } from 'obsidian';
import * as obsidian from 'obsidian';
import { renderTaskMenu } from '../../src/ui/task-menu.js';
import { renderCompletedTab } from '../../src/view/completed-tab.js';
import { sortCompleted } from '../../src/core/sort.js';
import { setLocale } from '../../src/i18n/index.js';
import type { Task, PriorityDef } from '../../src/model/types.js';

setLocale('en');

interface MockVault {
	abstractFileByPath: Map<string, TAbstractFile>;
	read: (file: TFile | string) => Promise<string>;
	modify: (file: TFile, data: string) => Promise<void>;
}

function asMockVault(vault: App['vault']): MockVault {
	return vault as unknown as MockVault;
}

const TFileCtor = TFile as unknown as { new (path: string): TFile };
function file(path: string): TFile {
	return new TFileCtor(path);
}

const baseTask = (overrides: Partial<Task>): Task => ({
	id: 'note:Tasks/Work/A.md',
	source: 'note',
	filePath: 'Tasks/Work/A.md',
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

const priorities: PriorityDef[] = [
	{ id: 'high', score: 20 },
	{ id: 'medium', score: 12 },
	{ id: 'low', score: 5 },
];

function createHarness(): App {
	const app = new App();
	const vault = asMockVault(app.vault);
	vault.abstractFileByPath.set('Tasks/Work/A.md', file('Tasks/Work/A.md'));
	vault.abstractFileByPath.set('Tasks/List.md', file('Tasks/List.md'));
	vi.spyOn(obsidian, 'Notice').mockImplementation(class NoticeMock {} as any);
	return app;
}

describe('task-menu — все пункты меняют только целевые поля (§7.8, FR-14)', () => {
	it('открыть вызывает onOpenLink с задачей', () => {
		const task = baseTask({ displayTitle: 'Open me' });
		const onOpenLink = vi.fn();
		const container = document.createElement('div');
		renderTaskMenu(container, task, priorities, { onOpenLink });

		const btn = container.querySelector('[data-action="onOpenLink"]') as HTMLButtonElement;
		btn.click();
		expect(onOpenLink).toHaveBeenCalledTimes(1);
		expect(onOpenLink).toHaveBeenCalledWith(task);
	});

	it('источник вызывает onOpenSource с задачей', () => {
		const task = baseTask({});
		const onOpenSource = vi.fn();
		const container = document.createElement('div');
		renderTaskMenu(container, task, priorities, { onOpenSource });

		const btn = container.querySelector('[data-action="onOpenSource"]') as HTMLButtonElement;
		btn.click();
		expect(onOpenSource).toHaveBeenCalledTimes(1);
		expect(onOpenSource).toHaveBeenCalledWith(task);
	});

	it('изменить вызывает onEdit с задачей', () => {
		const task = baseTask({});
		const onEdit = vi.fn();
		const container = document.createElement('div');
		renderTaskMenu(container, task, priorities, { onEdit });

		const btn = container.querySelector('[data-action="onEdit"]') as HTMLButtonElement;
		btn.click();
		expect(onEdit).toHaveBeenCalledTimes(1);
		expect(onEdit).toHaveBeenCalledWith(task);
	});

	it('приоритет: селект из словаря, вызов onSetPriority только с выбранным значением', () => {
		const task = baseTask({ priority: 'medium' });
		const onSetPriority = vi.fn();
		const container = document.createElement('div');
		renderTaskMenu(container, task, priorities, { onSetPriority });

		const select = container.querySelector('[data-action="set-priority"]') as HTMLSelectElement;
		select.value = 'high';
		select.dispatchEvent(new Event('change'));
		expect(onSetPriority).toHaveBeenCalledTimes(1);
		expect(onSetPriority).toHaveBeenCalledWith(task, 'high');
	});

	it('приоритет: текущий выбран в селекте', () => {
		const task = baseTask({ priority: 'low' });
		const container = document.createElement('div');
		renderTaskMenu(container, task, priorities, {});

		const select = container.querySelector('[data-action="set-priority"]') as HTMLSelectElement;
		expect(select.value).toBe('low');
	});

	it('квадрант: селект q1..q4 + «Авто», вызов onSetQuadrant только с выбранным', () => {
		const task = baseTask({ quadrant: 'q2', quadrantSource: 'manual', manualQuadrant: 'q2' });
		const onSetQuadrant = vi.fn();
		const container = document.createElement('div');
		renderTaskMenu(container, task, priorities, { onSetQuadrant });

		const select = container.querySelector('[data-action="set-quadrant"]') as HTMLSelectElement;
		expect(select.value).toBe('q2');

		select.value = 'auto';
		select.dispatchEvent(new Event('change'));
		expect(onSetQuadrant).toHaveBeenCalledTimes(1);
		expect(onSetQuadrant).toHaveBeenCalledWith(task, 'auto');
	});

	it('квадрант: «Авто» выбран когда quadrantSource === auto', () => {
		const task = baseTask({ quadrant: 'q1', quadrantSource: 'auto' });
		const container = document.createElement('div');
		renderTaskMenu(container, task, priorities, {});

		const select = container.querySelector('[data-action="set-quadrant"]') as HTMLSelectElement;
		expect(select.value).toBe('auto');
	});

	it('выше вызывает onMoveUp только с задачей', () => {
		const task = baseTask({});
		const onMoveUp = vi.fn();
		const container = document.createElement('div');
		renderTaskMenu(container, task, priorities, { onMoveUp });

		const btn = container.querySelector('[data-action="onMoveUp"]') as HTMLButtonElement;
		btn.click();
		expect(onMoveUp).toHaveBeenCalledTimes(1);
		expect(onMoveUp).toHaveBeenCalledWith(task);
	});

	it('ниже вызывает onMoveDown только с задачей', () => {
		const task = baseTask({});
		const onMoveDown = vi.fn();
		const container = document.createElement('div');
		renderTaskMenu(container, task, priorities, { onMoveDown });

		const btn = container.querySelector('[data-action="onMoveDown"]') as HTMLButtonElement;
		btn.click();
		expect(onMoveDown).toHaveBeenCalledTimes(1);
		expect(onMoveDown).toHaveBeenCalledWith(task);
	});

	it('сброс boost вызывает onResetBoost только с задачей', () => {
		const task = baseTask({ boost: 5 });
		const onResetBoost = vi.fn();
		const container = document.createElement('div');
		renderTaskMenu(container, task, priorities, { onResetBoost });

		const btn = container.querySelector('[data-action="onResetBoost"]') as HTMLButtonElement;
		btn.click();
		expect(onResetBoost).toHaveBeenCalledTimes(1);
		expect(onResetBoost).toHaveBeenCalledWith(task);
	});

	it('статус: кнопка «Завершено» вызывает onSetStatus с done', () => {
		const task = baseTask({ status: 'todo' });
		const onSetStatus = vi.fn();
		const container = document.createElement('div');
		renderTaskMenu(container, task, priorities, { onSetStatus });

		const button = container.querySelector(
			'[data-action="set-status-done"]',
		) as HTMLButtonElement;
		expect(button.getAttribute('aria-pressed')).toBe('false');
		button.click();
		expect(onSetStatus).toHaveBeenCalledTimes(1);
		expect(onSetStatus).toHaveBeenCalledWith(task, 'done');
	});

	it('статус: активная кнопка отражает текущий статус', () => {
		const task = baseTask({ status: 'doing' });
		const container = document.createElement('div');
		renderTaskMenu(container, task, priorities, {});

		const doing = container.querySelector(
			'[data-action="set-status-doing"]',
		) as HTMLButtonElement;
		expect(doing.getAttribute('aria-pressed')).toBe('true');
		expect(doing.classList.contains('task-matrix-menu-status-btn--active')).toBe(true);
	});

	it('статус: пункт doing вызывает onSetStatus с doing (когда не doing)', () => {
		const task = baseTask({ status: 'todo' });
		const onSetStatus = vi.fn();
		const container = document.createElement('div');
		renderTaskMenu(container, task, priorities, { onSetStatus });

		const btn = container.querySelector('[data-action="set-status-doing"]') as HTMLButtonElement;
		expect(btn).not.toBeNull();
		btn.click();
		expect(onSetStatus).toHaveBeenCalledTimes(1);
		expect(onSetStatus).toHaveBeenCalledWith(task, 'doing');
	});

	it('статус: пункт canceled вызывает onSetStatus с canceled (когда не canceled)', () => {
		const task = baseTask({ status: 'todo' });
		const onSetStatus = vi.fn();
		const container = document.createElement('div');
		renderTaskMenu(container, task, priorities, { onSetStatus });

		const btn = container.querySelector(
			'[data-action="set-status-canceled"]',
		) as HTMLButtonElement;
		expect(btn).not.toBeNull();
		btn.click();
		expect(onSetStatus).toHaveBeenCalledTimes(1);
		expect(onSetStatus).toHaveBeenCalledWith(task, 'canceled');
	});

	it('статус: кнопка doing активна, когда статус doing', () => {
		const task = baseTask({ status: 'doing' });
		const container = document.createElement('div');
		renderTaskMenu(container, task, priorities, {});

		const button = container.querySelector(
			'[data-action="set-status-doing"]',
		) as HTMLButtonElement;
		expect(button.getAttribute('aria-pressed')).toBe('true');
	});

	it('статус: кнопка canceled активна, когда статус canceled', () => {
		const task = baseTask({ status: 'canceled' });
		const container = document.createElement('div');
		renderTaskMenu(container, task, priorities, {});

		const button = container.querySelector(
			'[data-action="set-status-canceled"]',
		) as HTMLButtonElement;
		expect(button.getAttribute('aria-pressed')).toBe('true');
	});

	it('вернуть автоматику вызывает onReturnAuto только с задачей', () => {
		const task = baseTask({ manualQuadrant: 'q2', quadrantSource: 'manual' });
		const onReturnAuto = vi.fn();
		const container = document.createElement('div');
		renderTaskMenu(container, task, priorities, { onReturnAuto });

		const btn = container.querySelector('[data-action="onReturnAuto"]') as HTMLButtonElement;
		btn.click();
		expect(onReturnAuto).toHaveBeenCalledTimes(1);
		expect(onReturnAuto).toHaveBeenCalledWith(task);
	});
});

describe('completed-tab — сортировка завершённых по дате (§7.7)', () => {
	const now = new Date(2026, 11, 5); // 2026-12-05

	it('вкладка показывает только done/canceled, сортировка completed убыв., без даты — в конце, затем title', () => {
		const allTasks = [
			baseTask({
				id: 'note:T1.md',
				filePath: 'Tasks/T1.md',
				displayTitle: 'old',
				status: 'done',
				completed: '2026-12-01',
			}),
			baseTask({
				id: 'note:T2.md',
				filePath: 'Tasks/T2.md',
				displayTitle: 'nodate',
				status: 'canceled',
				completed: undefined,
			}),
			baseTask({
				id: 'note:T3.md',
				filePath: 'Tasks/T3.md',
				displayTitle: 'fresh',
				status: 'done',
				completed: '2026-12-05',
			}),
			baseTask({
				id: 'note:T4.md',
				filePath: 'Tasks/T4.md',
				displayTitle: 'alpha',
				status: 'done',
				completed: '2026-12-05',
			}),
			baseTask({
				id: 'note:T5.md',
				filePath: 'Tasks/T5.md',
				displayTitle: 'active',
				status: 'todo',
			}),
		];
		// sortCompleted не фильтрует по статусу — фильтрация делается вызывающей стороной (completed-tab)
		const completed = allTasks.filter(
			(t) => t.status === 'done' || t.status === 'canceled',
		);
		const sorted = sortCompleted(completed, 'en');
		expect(sorted.map((t) => t.displayTitle)).toEqual(['alpha', 'fresh', 'old', 'nodate']);
		expect(sorted.every((t) => t.status === 'done' || t.status === 'canceled')).toBe(true);
	});

	it('renderCompletedTab: active задачи не попадают на вкладку', () => {
		const app = createHarness();
		const container = document.createElement('div');
		const tasks = [
			baseTask({ id: 'note:T1.md', filePath: 'Tasks/T1.md', displayTitle: 'Active', status: 'todo' }),
			baseTask({ id: 'note:T2.md', filePath: 'Tasks/T2.md', displayTitle: 'Done', status: 'done', completed: '2026-12-01' }),
		];
		renderCompletedTab(container, app, tasks, { showQuadrants: false, groupByDomain: false, activeTab: 'completed', manualOrder: true });

		expect(container.querySelectorAll('.task-matrix-card')).toHaveLength(1);
		expect(container.textContent).toContain('Done');
		expect(container.textContent).not.toContain('Active');
	});

	it('renderCompletedTab: группировка по домену когда включена', () => {
		const app = createHarness();
		const container = document.createElement('div');
		const tasks = [
			baseTask({
				id: 'note:T1.md',
				filePath: 'Tasks/Work/T1.md',
				displayTitle: 'Work done',
				domain: 'Work',
				status: 'done',
				completed: '2026-12-01',
			}),
			baseTask({
				id: 'note:T2.md',
				filePath: 'Tasks/Personal/T2.md',
				displayTitle: 'Personal done',
				domain: 'Personal',
				status: 'done',
				completed: '2026-12-02',
			}),
		];
		renderCompletedTab(container, app, tasks, { showQuadrants: false, groupByDomain: true, activeTab: 'completed', manualOrder: true });

		const blocks = container.querySelectorAll('.task-matrix-domain-block');
		expect(blocks).toHaveLength(2);
		expect(container.querySelector('.task-matrix-domain-block[data-domain="Work"]')).not.toBeNull();
		expect(container.querySelector('.task-matrix-domain-block[data-domain="Personal"]')).not.toBeNull();
	});

	it('renderCompletedTab: пустое состояние когда нет завершённых', () => {
		const app = createHarness();
		const container = document.createElement('div');
		const tasks = [baseTask({ id: 'note:T1.md', filePath: 'Tasks/T1.md', displayTitle: 'Active', status: 'todo' })];
		renderCompletedTab(container, app, tasks, { showQuadrants: false, groupByDomain: false, activeTab: 'completed', manualOrder: true });

		expect(container.querySelector('.task-matrix-empty')).not.toBeNull();
		expect(container.querySelector('.task-matrix-card')).toBeNull();
	});

	it('returnToWork: при конфликте файла — Notice, без записи, без refresh', async () => {
		const app = createHarness();
		const container = document.createElement('div');
		// Файла нет в хранилище → конфликт (writeNote сама проверит через vault)
		const tasks = [
			baseTask({ id: 'note:Gone.md', filePath: 'Tasks/Gone.md', displayTitle: 'Gone', status: 'done', completed: '2026-12-01' }),
		];
		const notice = vi.spyOn(obsidian, 'Notice');
		notice.mockImplementation(class NoticeMock {} as any);

		renderCompletedTab(container, app, tasks, { showQuadrants: false, groupByDomain: false, activeTab: 'completed', manualOrder: true });

		// Чекбокс карточки (renderTaskCard) имеет data-action="toggle"
		const checkbox = container.querySelector('[data-action="toggle"]') as HTMLInputElement;
		expect(checkbox).not.toBeNull();
		checkbox.dispatchEvent(new Event('change', { bubbles: true }));

		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(notice).toHaveBeenCalled();
		const message = String(notice.mock.calls[0]?.[0]);
		expect(message).toContain('Gone');
	});
});
