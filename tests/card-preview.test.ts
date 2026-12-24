/**
 * T035: заголовок-карточки (инлайн-markdown), подписи словарей, Ctrl/Cmd-предпросмотр
 * и сохранение прокрутки (§5.2 п. 2, §5.3 п. 4–5, §5.4, §5.10, §5.13).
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

import { flattenInlineMarkup, renderTaskCard } from '../src/ui/task-card.js';
import { renderDashboard } from '../src/view/render.js';
import { TaskMatrixView } from '../src/view/task-matrix-view.js';
import { TaskStore } from '../src/data/task-store.js';
import { DEFAULT_SETTINGS } from '../src/model/defaults.js';
import { initialViewState } from '../src/view/state.js';
import { setLocale } from '../src/i18n/index.js';
import type { Task, TaskMatrixSettings } from '../src/model/types.js';

setLocale('en');

function makeTask(overrides: Partial<Task> = {}): Task {
	return {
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
		...overrides,
	};
}

function mount(): HTMLElement {
	const root = document.createElement('div');
	document.body.appendChild(root);
	return root;
}

afterEach(() => {
	document.body.replaceChildren();
	vi.restoreAllMocks();
});

describe('T035: инлайн-markdown заголовка карточки (§5.13)', () => {
	it('строку без разметки не отдаёт рендереру', () => {
		const root = mount();
		const renderMarkdown = vi.fn();
		const card = renderTaskCard(root, makeTask({ displayTitle: 'Plain task' }), {
			renderInlineMarkdown: renderMarkdown,
		});
		expect(renderMarkdown).not.toHaveBeenCalled();
		expect(card.querySelector('.task-matrix-title')?.textContent).toBe('Plain task');
	});

	it('заголовок с разметкой отдаётся рендереру; aria-label — исходный текст', () => {
		const root = mount();
		const renderMarkdown = vi.fn((_md: string, el: HTMLElement) => {
			const strong = el.ownerDocument.createElement('strong');
			strong.textContent = 'bold';
			el.appendChild(strong);
		});
		const card = renderTaskCard(root, makeTask({ displayTitle: '**bold**' }), {
			renderInlineMarkdown: renderMarkdown,
		});
		const link = card.querySelector('.task-matrix-title')!;
		expect(renderMarkdown).toHaveBeenCalledWith('**bold**', link, 'Tasks/Work/A.md');
		expect(link.querySelector('strong')?.textContent).toBe('bold');
		expect(link.getAttribute('aria-label')).toBe('Open: **bold**');
	});

	it('flattenInlineMarkup снимает <p>-обёртки и вложенные ссылки', () => {
		const link = document.createElement('a');
		const p = document.createElement('p');
		const strong = document.createElement('strong');
		strong.textContent = 'bold';
		const inner = document.createElement('a');
		inner.textContent = 'link';
		p.appendChild(strong);
		p.appendChild(inner);
		link.appendChild(p);

		flattenInlineMarkup(link);

		expect(link.querySelector('p')).toBeNull();
		expect(link.querySelector('a')).toBeNull();
		expect(link.textContent).toBe('boldlink');
		expect(link.querySelector('strong')?.textContent).toBe('bold');
	});
});

describe('T035: подписи словарей на чипах карточки (§5.2 п. 2)', () => {
	it('приоритет и энергия берут label из словаря настроек', () => {
		const root = mount();
		const card = renderTaskCard(
			root,
			makeTask({ priority: 'high', energy: 'low' }),
			{
				priorities: [{ id: 'high', label: 'Critical' }],
				energies: [{ id: 'low', label: 'Rest' }],
			},
		);
		expect(
			card.querySelector('.task-matrix-chip--priority .task-matrix-chip-value')?.textContent,
		).toBe('Critical');
		expect(
			card.querySelector('.task-matrix-chip--energy .task-matrix-chip-value')?.textContent,
		).toBe('Rest');
	});

	it('неизвестный id показывается как есть; без словаря — перевод встроенного', () => {
		const root = mount();
		const unknown = renderTaskCard(root, makeTask({ priority: 'weird' }), { priorities: [] });
		expect(
			unknown.querySelector('.task-matrix-chip--priority .task-matrix-chip-value')?.textContent,
		).toBe('weird');

		const builtin = renderTaskCard(root, makeTask({ priority: 'high' }));
		expect(
			builtin.querySelector('.task-matrix-chip--priority .task-matrix-chip-value')?.textContent,
		).toBe('High');
	});
});

describe('T035: сохранение прокрутки при перерисовке (§5.10)', () => {
	it('renderDashboard сохраняет scrollTop/scrollLeft контейнера и содержимого', () => {
		const container = document.createElement('div');
		document.body.appendChild(container);
		const state = initialViewState({
			view: { showQuadrants: true, groupByDomain: false, activeTab: 'active', manualOrder: true },
		});
		renderDashboard(container, { tasks: [makeTask()], state, hasRoot: true });
		container.scrollTop = 120;
		container.scrollLeft = 4;
		const content = container.querySelector<HTMLElement>('.task-matrix-content')!;
		content.scrollTop = 60;

		renderDashboard(container, { tasks: [makeTask()], state, hasRoot: true });

		expect(container.scrollTop).toBe(120);
		expect(container.scrollLeft).toBe(4);
		expect(container.querySelector<HTMLElement>('.task-matrix-content')!.scrollTop).toBe(60);
	});
});

/* ------------------------------------------------------------------ */
/* Вид: Ctrl/Cmd-предпросмотр                                          */
/* ------------------------------------------------------------------ */

const settings: TaskMatrixSettings = {
	...DEFAULT_SETTINGS,
	tasksRoot: 'Tasks',
	view: { showQuadrants: false, groupByDomain: false, activeTab: 'active', manualOrder: true },
};

function createApp(): App {
	const app = new App();
	const file = new (TFile as unknown as new (path: string) => TFile)('Tasks/Work/A.md');
	const vault = app.vault as unknown as {
		getAbstractFileByPath: (path: string) => unknown;
		getAllLoadedFiles: () => TFile[];
	};
	vault.getAbstractFileByPath = () => file;
	vault.getAllLoadedFiles = () => [file];
	return app;
}

async function openView(app: App, task: Task): Promise<{ view: TaskMatrixView; store: TaskStore }> {
	const store = new TaskStore();
	vi.spyOn(store, 'buildTasks').mockResolvedValue([task]);
	const leaf = { app } as unknown as WorkspaceLeaf;
	const view = new TaskMatrixView(leaf, structuredClone(settings), store);
	await (view as unknown as { onOpen: () => Promise<void> }).onOpen();
	return { view, store };
}

function flush(): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, 0));
}

describe('T035: Ctrl/Cmd-предпросмотр (§5.4)', () => {
	beforeEach(() => {
		document.body.replaceChildren();
	});

	it('заметка: Ctrl/Cmd-hover шлёт hover-link, обычное наведение — тишина', async () => {
		const app = createApp();
		const trigger = vi.spyOn(app.workspace, 'trigger');
		const task = makeTask({ id: 'note:Tasks/Work/A.md', filePath: 'Tasks/Work/A.md' });
		const { view } = await openView(app, task);
		const card = view.contentEl.querySelector<HTMLElement>('.task-matrix-card')!;

		card.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
		expect(trigger).not.toHaveBeenCalled();

		card.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, ctrlKey: true }));
		expect(trigger).toHaveBeenCalledTimes(1);
		const [name, payload] = trigger.mock.calls[0] as [string, Record<string, unknown>];
		expect(name).toBe('hover-link');
		expect(payload).toMatchObject({
			source: 'task-matrix',
			targetEl: card,
			linktext: 'Tasks/Work/A.md',
			sourcePath: 'Tasks/Work/A.md',
		});
		expect(payload.event).toBeInstanceOf(MouseEvent);
	});

	it('пункт списка: Ctrl/Cmd-hover показывает поповер с описанием только этого пункта', async () => {
		const app = createApp();
		const task = makeTask({
			id: 'list:Tasks/Work/A.md#tm-1',
			source: 'list',
			filePath: 'Tasks/Work/A.md',
			title: 'Find mentor',
			displayTitle: 'Find mentor',
			description: 'Only this item description',
		});
		const { view } = await openView(app, task);
		const card = view.contentEl.querySelector<HTMLElement>('.task-matrix-card')!;

		card.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
		expect(document.querySelector('.task-matrix-preview-popover')).toBeNull();

		card.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, ctrlKey: true }));
		const popover = document.querySelector('.task-matrix-preview-popover');
		expect(popover).not.toBeNull();
		expect(popover?.querySelector('.task-matrix-preview-title')?.textContent).toBe('Find mentor');
		expect(popover?.querySelector('.task-matrix-preview-description')?.textContent).toContain(
			'Only this item description',
		);

		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		expect(document.querySelector('.task-matrix-preview-popover')).toBeNull();
	});

	it('поповер без описания: только заголовок', async () => {
		const app = createApp();
		const task = makeTask({
			id: 'list:Tasks/Work/A.md#tm-2',
			source: 'list',
			displayTitle: 'No description',
		});
		const { view } = await openView(app, task);
		const card = view.contentEl.querySelector<HTMLElement>('.task-matrix-card')!;
		card.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, ctrlKey: true }));
		const popover = document.querySelector('.task-matrix-preview-popover');
		expect(popover?.querySelector('.task-matrix-preview-title')?.textContent).toBe('No description');
		expect(popover?.querySelector('.task-matrix-preview-description')).toBeNull();
	});

	it('повторные Ctrl/Cmd-mousemove на карточке заметки дают один hover-link; mouseleave сбрасывает', async () => {
		const app = createApp();
		const trigger = vi.spyOn(app.workspace, 'trigger');
		const task = makeTask({ id: 'note:Tasks/Work/A.md', filePath: 'Tasks/Work/A.md' });
		const { view } = await openView(app, task);
		const card = view.contentEl.querySelector<HTMLElement>('.task-matrix-card')!;

		card.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, ctrlKey: true }));
		card.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, ctrlKey: true }));
		card.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, metaKey: true }));
		expect(trigger).toHaveBeenCalledTimes(1);

		card.dispatchEvent(new MouseEvent('mouseleave', { bubbles: false }));
		card.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, ctrlKey: true }));
		expect(trigger).toHaveBeenCalledTimes(2);
	});

	it('поповер пункта списка не пересоздаётся на каждый mousemove', async () => {
		const app = createApp();
		const task = makeTask({
			id: 'list:Tasks/Work/A.md#tm-9',
			source: 'list',
			filePath: 'Tasks/Work/A.md',
			displayTitle: 'Once',
			description: 'desc',
		});
		const { view } = await openView(app, task);
		const card = view.contentEl.querySelector<HTMLElement>('.task-matrix-card')!;

		card.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, ctrlKey: true }));
		const first = document.querySelector('.task-matrix-preview-popover');
		expect(first).not.toBeNull();
		card.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, ctrlKey: true }));
		expect(document.querySelectorAll('.task-matrix-preview-popover')).toHaveLength(1);
		expect(document.querySelector('.task-matrix-preview-popover')).toBe(first);
	});

	it('поповер закрывается при прокрутке и при перерисовке вида', async () => {
		const app = createApp();
		const task = makeTask({
			id: 'list:Tasks/Work/A.md#tm-3',
			source: 'list',
			displayTitle: 'Scrollable',
			description: 'desc',
		});
		const { view } = await openView(app, task);
		const card = view.contentEl.querySelector<HTMLElement>('.task-matrix-card')!;

		card.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, ctrlKey: true }));
		expect(document.querySelector('.task-matrix-preview-popover')).not.toBeNull();
		document.dispatchEvent(new Event('scroll'));
		expect(document.querySelector('.task-matrix-preview-popover')).toBeNull();

		card.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, metaKey: true }));
		expect(document.querySelector('.task-matrix-preview-popover')).not.toBeNull();
		(view as unknown as { refresh: () => void }).refresh();
		await flush();
		expect(document.querySelector('.task-matrix-preview-popover')).toBeNull();
	});
});
