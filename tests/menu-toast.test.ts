/**
 * Меню карточки и тост отмены (T028, P2-5, P2-6, P2-9, P3-6):
 * меню — немодальный dialog-поповер, фокус возвращается инициатору,
 * pointerdown внутри <select> меню не закрывает, role=status тоста
 * не содержит кнопку.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

import { TaskMatrixView } from '../src/view/task-matrix-view.js';
import { TaskStore } from '../src/data/task-store.js';
import { DEFAULT_SETTINGS } from '../src/model/defaults.js';
import { setLocale } from '../src/i18n/index.js';
import { renderTaskMenu } from '../src/ui/task-menu.js';
import { bindOutsideClose } from '../src/ui/a11y.js';
import type { Task, TaskMatrixSettings } from '../src/model/types.js';

setLocale('en');

interface FrontmatterWrite {
	status?: string;
	priority?: string;
	quadrant?: string;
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

async function openView(app: App): Promise<TaskMatrixView> {
	const store = new TaskStore();
	vi.spyOn(store, 'buildTasks').mockResolvedValue([{ ...task, subtasks: { total: 0, done: 0 } }]);
	const leaf = { app } as unknown as WorkspaceLeaf;
	const view = new TaskMatrixView(leaf, structuredClone(settings), store);
	// contentEl в документе — иначе jsdom не ставит фокус.
	document.body.appendChild(view.contentEl);
	await (view as unknown as { onOpen: () => Promise<void> }).onOpen();
	return view;
}

function flush(): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, 0));
}

async function flushMicrotasks(rounds = 100): Promise<void> {
	for (let i = 0; i < rounds; i++) await Promise.resolve();
}

beforeEach(() => {
	document.body.replaceChildren();
});

afterEach(() => {
	vi.useRealTimers();
	document.body.replaceChildren();
});

describe('меню карточки (T028, P2-5/P2-6)', () => {
	it('меню — role="dialog" с именем, не role="menu"', () => {
		const root = document.createElement('div');
		document.body.appendChild(root);
		const menu = renderTaskMenu(root, task, [{ id: 'high', score: 20, label: 'High' }], {});
		expect(menu.getAttribute('role')).toBe('dialog');
		expect(menu.getAttribute('aria-label')).toBeTruthy();
	});

	it('bindOutsideClose игнорирует pointerdown внутри select/input/label', () => {
		const container = document.createElement('div');
		const insideSelect = document.createElement('select');
		container.appendChild(insideSelect);
		const outsideSelect = document.createElement('select');
		const outsideLabel = document.createElement('label');
		const outsideButton = document.createElement('button');
		document.body.append(container, outsideSelect, outsideLabel, outsideButton);

		const onClose = vi.fn();
		const unbind = bindOutsideClose(container, onClose);

		insideSelect.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
		outsideSelect.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
		outsideLabel.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
		expect(onClose).not.toHaveBeenCalled();

		outsideButton.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
		expect(onClose).toHaveBeenCalledTimes(1);
		unbind();
	});

	it('открытое меню: инициатор aria-haspopup="dialog" и aria-expanded="true"; Escape возвращает фокус', async () => {
		const { app } = createApp();
		const view = await openView(app);
		const menuButton = view.contentEl.querySelector('[data-action="menu"]') as HTMLButtonElement;
		expect(menuButton).not.toBeNull();

		menuButton.click();
		const menu = document.querySelector('.task-matrix-menu');
		expect(menu).not.toBeNull();
		expect(menu?.getAttribute('role')).toBe('dialog');
		expect(menu?.getAttribute('aria-label')).toBeTruthy();
		expect(menuButton.getAttribute('aria-haspopup')).toBe('dialog');
		expect(menuButton.getAttribute('aria-expanded')).toBe('true');

		menu!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		expect(document.querySelector('.task-matrix-menu')).toBeNull();
		expect(document.activeElement).toBe(menuButton);
		expect(menuButton.getAttribute('aria-expanded')).toBe('false');
	});

	it('pointerdown внутри <select> меню не закрывает меню', async () => {
		const { app } = createApp();
		const view = await openView(app);
		(view.contentEl.querySelector('[data-action="menu"]') as HTMLButtonElement).click();

		const select = document.querySelector(
			'.task-matrix-menu select[data-action="set-priority"]',
		)!;
		expect(select).not.toBeNull();
		select.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));

		expect(document.querySelector('.task-matrix-menu')).not.toBeNull();
	});

	it('смена приоритета переоткрывает меню: квадрант выбирается без повторного открытия вручную', async () => {
		const { app, writes } = createApp();
		const view = await openView(app);
		(view.contentEl.querySelector('[data-action="menu"]') as HTMLButtonElement).click();

		const prioritySelect = document.querySelector(
			'.task-matrix-menu select[data-action="set-priority"]',
		) as HTMLSelectElement;
		prioritySelect.value = 'high';
		prioritySelect.dispatchEvent(new Event('change'));
		await flush();
		await flush();

		expect(writes).toHaveLength(1);
		expect(writes[0]?.priority).toBe('high');
		// Меню снова открыто перерисовкой — второй селект доступен сразу.
		const quadrantSelect = document.querySelector(
			'.task-matrix-menu select[data-action="set-quadrant"]',
		) as HTMLSelectElement;
		expect(quadrantSelect).not.toBeNull();

		quadrantSelect.value = 'q3';
		quadrantSelect.dispatchEvent(new Event('change'));
		await flush();
		await flush();

		expect(writes).toHaveLength(2);
		expect(writes[1]?.quadrant).toBe('q3');
		expect(document.querySelector('.task-matrix-menu')).not.toBeNull();
	});
});

describe('тост отмены (T028, P2-9)', () => {
	it('role="status" на тексте и не содержит кнопку; «Отменить» возвращает прежний статус', async () => {
		const { app, writes } = createApp();
		const view = await openView(app);

		const checkbox = view.contentEl.querySelector('.task-matrix-checkbox') as HTMLInputElement;
		checkbox.checked = true;
		checkbox.dispatchEvent(new Event('change'));
		await flush();
		await flush();

		const toast = document.querySelector('.task-matrix-toast') as HTMLElement;
		expect(toast).not.toBeNull();
		expect(toast.getAttribute('role')).toBeNull();
		const status = toast.querySelector('[role="status"]') as HTMLElement;
		expect(status).not.toBeNull();
		expect(status.textContent).toContain('A');
		const undo = toast.querySelector('.task-matrix-toast-undo') as HTMLButtonElement;
		expect(undo).not.toBeNull();
		expect(status.contains(undo)).toBe(false);

		undo.click();
		await flush();
		await flush();
		expect(writes[writes.length - 1]?.status).toBe('todo');
	});

	it('таймер тоста останавливается на hover и возобновляется после ухода', async () => {
		vi.useFakeTimers();
		const { app } = createApp();
		const view = await openView(app);

		const checkbox = view.contentEl.querySelector('.task-matrix-checkbox') as HTMLInputElement;
		checkbox.checked = true;
		checkbox.dispatchEvent(new Event('change'));
		await flushMicrotasks();

		const toast = document.querySelector('.task-matrix-toast') as HTMLElement;
		expect(toast).not.toBeNull();

		toast.dispatchEvent(new MouseEvent('pointerenter', { bubbles: true }));
		vi.advanceTimersByTime(20000);
		expect(document.body.contains(toast)).toBe(true);

		toast.dispatchEvent(new MouseEvent('pointerleave', { bubbles: true }));
		vi.advanceTimersByTime(9999);
		expect(document.body.contains(toast)).toBe(true);
		vi.advanceTimersByTime(2);
		expect(document.body.contains(toast)).toBe(false);
	});
});

describe('T028 verify (tester): фокус после перерисовки, тост-focus, позиционирование', () => {
	it('после рендера закрытый инициатор: aria-haspopup="dialog", aria-expanded="false"; role="menu" в виде нет', async () => {
		const { app } = createApp();
		const view = await openView(app);
		const btn = view.contentEl.querySelector('[data-action="menu"]') as HTMLButtonElement;
		expect(btn.getAttribute('aria-haspopup')).toBe('dialog');
		expect(btn.getAttribute('aria-expanded')).toBe('false');
		expect(view.contentEl.querySelector('[role="menu"]')).toBeNull();
	});

	it('pointerdown вне меню закрывает меню и возвращает фокус инициатору', async () => {
		const { app } = createApp();
		const view = await openView(app);
		const btn = view.contentEl.querySelector('[data-action="menu"]') as HTMLButtonElement;
		btn.click();
		expect(document.querySelector('.task-matrix-menu')).not.toBeNull();
		document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
		expect(document.querySelector('.task-matrix-menu')).toBeNull();
		expect(document.activeElement).toBe(btn);
		expect(btn.getAttribute('aria-expanded')).toBe('false');
	});

	it('перерисовка с той же карточкой: фокус на новой кнопке меню, не на удалённой', async () => {
		const { app } = createApp();
		const view = await openView(app);
		const oldBtn = view.contentEl.querySelector('[data-action="menu"]') as HTMLButtonElement;
		oldBtn.click();
		expect(document.querySelector('.task-matrix-menu')).not.toBeNull();
		view.refresh();
		await flush(); await flush(); await flush();
		const newBtn = view.contentEl.querySelector('[data-action="menu"]') as HTMLButtonElement;
		expect(newBtn).not.toBe(oldBtn);
		expect(document.querySelector('.task-matrix-menu')).toBeNull();
		expect(document.activeElement).toBe(newBtn);
	});

	it('карточка исчезла после перерисовки: фокус на контейнере вида (tabindex="-1"), не в body', async () => {
		const { app } = createApp();
		const view = await openView(app);
		(view.contentEl.querySelector('[data-action="menu"]') as HTMLButtonElement).click();
		expect(document.querySelector('.task-matrix-menu')).not.toBeNull();
		const store = (view as unknown as { store: TaskStore }).store;
		vi.spyOn(store, 'buildTasks').mockResolvedValue([]);
		view.refresh();
		await flush(); await flush(); await flush();
		expect(document.querySelector('.task-matrix-menu')).toBeNull();
		expect(document.activeElement).toBe(view.contentEl);
		expect(view.contentEl.getAttribute('tabindex')).toBe('-1');
		expect(document.activeElement).not.toBe(document.body);
	});

	it('после смены приоритета меню переоткрыто, фокус на том же (новом) селекте приоритета', async () => {
		const { app } = createApp();
		const view = await openView(app);
		(view.contentEl.querySelector('[data-action="menu"]') as HTMLButtonElement).click();
		const prioritySelect = document.querySelector(
			'.task-matrix-menu select[data-action="set-priority"]',
		) as HTMLSelectElement;
		prioritySelect.value = 'high';
		prioritySelect.dispatchEvent(new Event('change'));
		await flush(); await flush(); await flush(); await flush();
		const quadrantSelect = document.querySelector(
			'.task-matrix-menu select[data-action="set-quadrant"]',
		) as HTMLSelectElement;
		expect(quadrantSelect).not.toBeNull();
		expect(document.activeElement).toBe(document.querySelector('.task-matrix-menu select[data-action="set-priority" ]'));
	});

	it('positionMenu: у нижней карточки флип вверх, высота по scrollHeight, max-height от места сверху', async () => {
		const { app } = createApp();
		const view = await openView(app);
		Object.defineProperty(document.documentElement, 'clientWidth', { value: 1280, configurable: true });
		Object.defineProperty(document.documentElement, 'clientHeight', { value: 800, configurable: true });
		const anchor = document.createElement('button');
		document.body.appendChild(anchor);
		const rectTop = 740;
		anchor.getBoundingClientRect = () =>
			({ x: 100, y: rectTop, top: rectTop, bottom: rectTop + 40, left: 100, right: 140, width: 40, height: 40, toJSON: () => ({}) }) as DOMRect;
		const menu = document.createElement('div');
		document.body.appendChild(menu);
		Object.defineProperty(menu, 'scrollHeight', { value: 432, configurable: true });
		(view as unknown as { positionMenu: (m: HTMLElement, a: HTMLElement, w: number) => void }).positionMenu(menu, anchor, 260);
		expect(parseFloat(menu.style.maxHeight)).toBe(740 - 4 - 8);
		expect(parseFloat(menu.style.top)).toBe(740 - 4 - 432);
	});

	it('positionMenu: у верхней карточки открытие вниз без флипа', async () => {
		const { app } = createApp();
		const view = await openView(app);
		Object.defineProperty(document.documentElement, 'clientWidth', { value: 1280, configurable: true });
		Object.defineProperty(document.documentElement, 'clientHeight', { value: 800, configurable: true });
		const anchor = document.createElement('button');
		document.body.appendChild(anchor);
		anchor.getBoundingClientRect = () =>
			({ x: 100, y: 10, top: 10, bottom: 50, left: 100, right: 140, width: 40, height: 40, toJSON: () => ({}) }) as DOMRect;
		const menu = document.createElement('div');
		document.body.appendChild(menu);
		Object.defineProperty(menu, 'scrollHeight', { value: 432, configurable: true });
		(view as unknown as { positionMenu: (m: HTMLElement, a: HTMLElement, w: number) => void }).positionMenu(menu, anchor, 260);
		expect(parseFloat(menu.style.top)).toBe(54);
		expect(parseFloat(menu.style.maxHeight)).toBe(800 - 8 - 54);
	});

	it('тост: фокус не перехватывает, живёт 10 с, пауза на focusin', async () => {
		vi.useFakeTimers();
		const { app } = createApp();
		const view = await openView(app);
		const checkbox = view.contentEl.querySelector('.task-matrix-checkbox') as HTMLInputElement;
		checkbox.checked = true;
		checkbox.dispatchEvent(new Event('change'));
		await flushMicrotasks();

		const toast = document.querySelector('.task-matrix-toast') as HTMLElement;
		expect(toast).not.toBeNull();
		const undo = toast.querySelector('.task-matrix-toast-undo') as HTMLButtonElement;
		expect(document.activeElement).not.toBe(undo);
		expect(toast.contains(document.activeElement)).toBe(false);

		vi.advanceTimersByTime(9999);
		expect(document.body.contains(toast)).toBe(true);

		toast.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
		vi.advanceTimersByTime(60000);
		expect(document.body.contains(toast)).toBe(true);

		toast.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
		vi.advanceTimersByTime(2);
		expect(document.body.contains(toast)).toBe(false);
	});
});