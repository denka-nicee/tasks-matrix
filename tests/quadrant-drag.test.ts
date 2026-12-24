/**
 * T036: перетаскивание задач между квадрантами и ручной режим (§5.6).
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

import { App, TFile, TFolder, type WorkspaceLeaf } from 'obsidian';

import { TaskMatrixView } from '../src/view/task-matrix-view.js';
import { TaskStore } from '../src/data/task-store.js';
import { renderDashboard } from '../src/view/render.js';
import { initialViewState } from '../src/view/state.js';
import { DEFAULT_SETTINGS } from '../src/model/defaults.js';
import { setLocale } from '../src/i18n/index.js';
import type { Quadrant, Task, TaskMatrixSettings } from '../src/model/types.js';

setLocale('en');

const TFileCtor = TFile as unknown as new (path: string) => TFile;
const TFolderCtor = TFolder as unknown as new (path: string) => TFolder;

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

const settings = (manualOrder: boolean, groupByDomain = false): TaskMatrixSettings => ({
	...structuredClone(DEFAULT_SETTINGS),
	tasksRoot: 'Tasks',
	view: { showQuadrants: true, groupByDomain, activeTab: 'active', manualOrder },
});

interface Harness {
	app: App;
	fms: Map<string, Record<string, unknown>>;
	writes: string[];
}

function createApp(paths: string[]): Harness {
	const app = new App();
	const fms = new Map<string, Record<string, unknown>>();
	const files = new Map<string, TFile>();
	const writes: string[] = [];
	for (const p of paths) {
		files.set(p, new TFileCtor(p));
		fms.set(p, { type: 'task' });
	}
	(app.vault as unknown as {
		getAbstractFileByPath: (p: string) => unknown;
	}).getAbstractFileByPath = (p: string) => files.get(p) ?? null;
	(app as unknown as { fileManager: unknown }).fileManager = {
		processFrontMatter: async (
			file: TFile,
			callback: (frontmatter: Record<string, unknown>) => void,
		): Promise<void> => {
			const fm = fms.get(file.path);
			if (!fm) return;
			writes.push(file.path);
			callback(fm);
		},
	};
	return { app, fms, writes };
}

async function openView(
	app: App,
	tasks: Task[],
	opts: { manualOrder?: boolean; persist?: () => void; groupByDomain?: boolean } = {},
): Promise<{ view: TaskMatrixView; store: TaskStore }> {
	const store = new TaskStore();
	vi.spyOn(store, 'buildTasks').mockResolvedValue(tasks);
	const leaf = { app } as unknown as WorkspaceLeaf;
	const view = new TaskMatrixView(
		leaf,
		settings(opts.manualOrder ?? false, opts.groupByDomain ?? false),
		store,
		opts.persist,
	);
	await (view as unknown as { onOpen: () => Promise<void> }).onOpen();
	return { view, store };
}

interface ViewInternals {
	dropTask: (draggedId: string, target: Task, before: boolean) => Promise<void>;
	dropToQuadrant: (draggedId: string, quadrant: Quadrant) => Promise<void>;
	resetManualOrder: () => Promise<void>;
	state: { manualOrder: boolean };
}

function internals(view: TaskMatrixView): ViewInternals {
	return view as unknown as ViewInternals;
}

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
	document.body.replaceChildren();
	setLocale('en');
});

describe('T036: drop между квадрантами в виде', () => {
	it('dropTask на карточку другого квадранта пишет ручной квадрант, boost и включает ручной режим', async () => {
		const { app, fms } = createApp(['Tasks/Work/A.md', 'Tasks/Work/B.md']);
		const a = makeTask({ id: 'note:Tasks/Work/A.md', filePath: 'Tasks/Work/A.md', quadrant: 'q1' });
		const b = makeTask({
			id: 'note:Tasks/Work/B.md',
			filePath: 'Tasks/Work/B.md',
			displayTitle: 'B',
			quadrant: 'q3',
			priority: 'high',
		});
		const persist = vi.fn();
		const { view } = await openView(app, [a, b], { persist });

		await internals(view).dropTask(a.id, b, true);
		await flush();

		const fmA = fms.get('Tasks/Work/A.md')!;
		expect(fmA.quadrant).toBe('q3');
		expect(typeof fmA.boost).toBe('number');
		expect(internals(view).state.manualOrder).toBe(true);
		expect(persist).toHaveBeenCalled();
	});

	it('dropTask в том же квадранте меняет только boost (без ручного квадранта)', async () => {
		const { app, fms } = createApp(['Tasks/Work/A.md', 'Tasks/Work/B.md']);
		const a = makeTask({ id: 'note:Tasks/Work/A.md', filePath: 'Tasks/Work/A.md', quadrant: 'q1' });
		const b = makeTask({
			id: 'note:Tasks/Work/B.md',
			filePath: 'Tasks/Work/B.md',
			displayTitle: 'B',
			quadrant: 'q1',
			priority: 'high',
		});
		const { view } = await openView(app, [a, b]);

		await internals(view).dropTask(a.id, b, false);
		await flush();

		const fmA = fms.get('Tasks/Work/A.md')!;
		expect('quadrant' in fmA).toBe(false);
		expect(typeof fmA.boost).toBe('number');
	});

	it('dropToQuadrant на тело квадранта ставит ручной квадрант, boost не трогает', async () => {
		const { app, fms } = createApp(['Tasks/Work/A.md']);
		const a = makeTask({ id: 'note:Tasks/Work/A.md', filePath: 'Tasks/Work/A.md', quadrant: 'q1' });
		const persist = vi.fn();
		const { view } = await openView(app, [a], { persist });

		await internals(view).dropToQuadrant(a.id, 'q2');
		await flush();

		const fmA = fms.get('Tasks/Work/A.md')!;
		expect(fmA.quadrant).toBe('q2');
		expect('boost' in fmA).toBe(false);
		expect(internals(view).state.manualOrder).toBe(true);
		expect(persist).toHaveBeenCalled();
	});

	it('dropToQuadrant в свой же квадрант — ничего не делает', async () => {
		const { app, writes } = createApp(['Tasks/Work/A.md']);
		const a = makeTask({ id: 'note:Tasks/Work/A.md', filePath: 'Tasks/Work/A.md', quadrant: 'q1' });
		const persist = vi.fn();
		const { view } = await openView(app, [a], { persist });

		await internals(view).dropToQuadrant(a.id, 'q1');
		await flush();

		expect(writes).toHaveLength(0);
		expect(persist).not.toHaveBeenCalled();
	});

	it('resetManualOrder очищает и boost, и ручные квадранты активных задач', async () => {
		const { app, fms } = createApp(['Tasks/Work/A.md']);
		const a = makeTask({
			id: 'note:Tasks/Work/A.md',
			filePath: 'Tasks/Work/A.md',
			quadrant: 'q2',
			manualQuadrant: 'q2',
			quadrantSource: 'manual',
			boost: 4,
		});
		fms.set('Tasks/Work/A.md', { type: 'task', quadrant: 'q2', boost: 4 });
		const { view } = await openView(app, [a]);

		await internals(view).resetManualOrder();
		await flush();

		const fmA = fms.get('Tasks/Work/A.md')!;
		expect('boost' in fmA).toBe(false);
		expect('quadrant' in fmA).toBe(false);
	});

	it('переключение «Авто»/«Ручной» сбрасывает кэш задач (раскладка пересобирается)', async () => {
		const { app } = createApp([]);
		const a = makeTask({ id: 'note:Tasks/Work/A.md', filePath: 'Tasks/Work/A.md', quadrant: 'q1' });
		const { view, store } = await openView(app, [a], { manualOrder: true });
		const invalidate = vi.spyOn(store, 'invalidateAll');
		const auto = Array.from(
			view.contentEl.querySelectorAll<HTMLButtonElement>('.task-matrix-segment'),
		).find((button) => button.textContent === 'Auto');
		expect(auto).toBeDefined();
		auto!.click();
		expect(invalidate).toHaveBeenCalled();
		expect(internals(view).state.manualOrder).toBe(false);
	});

	it('группировка по доменам: drop на карточку другого домена запрещён (§5.17 п. 2)', async () => {
		const { app, fms } = createApp(['Tasks/Work/A.md', 'Tasks/Home/B.md']);
		const a = makeTask({
			id: 'note:Tasks/Work/A.md',
			filePath: 'Tasks/Work/A.md',
			domain: 'Work',
			quadrant: 'q1',
		});
		const b = makeTask({
			id: 'note:Tasks/Home/B.md',
			filePath: 'Tasks/Home/B.md',
			domain: 'Home',
			displayTitle: 'B',
			quadrant: 'q3',
		});
		const { view } = await openView(app, [a, b], { groupByDomain: true });

		await internals(view).dropTask(a.id, b, true);
		await flush();

		// Цель другого домена бросок не принимает: ни квадрант, ни boost не меняются.
		const fmA = fms.get('Tasks/Work/A.md')!;
		expect('quadrant' in fmA).toBe(false);
		expect('boost' in fmA).toBe(false);
	});
});

describe('T036: drop-цели квадранта в разметке', () => {
	function dropEvent(draggedId: string, target: Element): void {
		const event = new Event('drop', { bubbles: true, cancelable: true });
		Object.defineProperty(event, 'dataTransfer', {
			value: {
				getData: (type: string): string =>
					type === 'application/x-task-matrix' || type === 'text/plain' ? draggedId : '',
			},
		});
		target.dispatchEvent(event);
	}

	function stateWith(manualOrder: boolean) {
		return initialViewState({
			view: { showQuadrants: true, groupByDomain: false, activeTab: 'active', manualOrder },
		});
	}

	it('drop на тело квадранта вызывает onDropQuadrant; dragover подсвечивает квадрант', () => {
		const container = document.createElement('div');
		const onDropTask = vi.fn();
		const onDropQuadrant = vi.fn();
		renderDashboard(container, {
			tasks: [makeTask()],
			state: stateWith(true),
			hasRoot: true,
			cardActions: { onDropTask, onDropQuadrant },
		});
		const q3 = container.querySelector('.task-matrix-quadrant[data-quadrant="q3"]')!;
		q3.dispatchEvent(new Event('dragover', { bubbles: true, cancelable: true }));
		expect(q3.classList.contains('task-matrix-quadrant--drop-target')).toBe(true);
		dropEvent('note:Tasks/Work/A.md', q3);
		expect(onDropQuadrant).toHaveBeenCalledWith('note:Tasks/Work/A.md', 'q3');
		expect(q3.classList.contains('task-matrix-quadrant--drop-target')).toBe(false);
	});

	it('drop на карточку обрабатывает onDropTask, onDropQuadrant не вызывается', () => {
		const container = document.createElement('div');
		const onDropTask = vi.fn();
		const onDropQuadrant = vi.fn();
		renderDashboard(container, {
			tasks: [makeTask()],
			state: stateWith(true),
			hasRoot: true,
			cardActions: { onDropTask, onDropQuadrant },
		});
		const card = container.querySelector('.task-matrix-card')!;
		dropEvent('note:Tasks/Other/B.md', card);
		expect(onDropTask).toHaveBeenCalledWith('note:Tasks/Other/B.md', expect.anything(), expect.any(Boolean));
		expect(onDropQuadrant).not.toHaveBeenCalled();
	});

	it('без onDropQuadrant (фильтр активен / список) квадрант не ловит drop', () => {
		const container = document.createElement('div');
		renderDashboard(container, {
			tasks: [makeTask()],
			state: stateWith(true),
			hasRoot: true,
			cardActions: { onDropTask: vi.fn() },
		});
		const q3 = container.querySelector('.task-matrix-quadrant[data-quadrant="q3"]')!;
		q3.dispatchEvent(new Event('dragover', { bubbles: true, cancelable: true }));
		expect(q3.classList.contains('task-matrix-quadrant--drop-target')).toBe(false);
	});
});

describe('T036: ручной квадрант в авто/ручном режиме (§5.6 п. 3)', () => {
	function seedNoteApp(manualOrder: boolean): App {
		const app = new App();
		const root = new TFolderCtor('Tasks');
		const work = new TFolderCtor('Tasks/Work');
		const file = new TFileCtor('Tasks/Work/A.md');
		root.children = [work];
		work.children = [file];
		const vault = app.vault as unknown as {
			abstractFileByPath: Map<string, unknown>;
			allLoadedFiles: TFile[];
		};
		vault.abstractFileByPath.set('Tasks', root);
		vault.abstractFileByPath.set('Tasks/Work', work);
		vault.abstractFileByPath.set(file.path, file);
		vault.allLoadedFiles = [file];
		const frontmatter = { type: 'task', priority: 'low', quadrant: 'q1' };
		(app.metadataCache as unknown as { getCache: (path: string) => unknown }).getCache = (
			path: string,
		) => (path === file.path ? { frontmatter } : null);
		return app;
	}

	it('авторежим: раскладка по автооценке, ручной квадрант остаётся в задаче', async () => {
		const app = seedNoteApp(false);
		const tasks = await new TaskStore().buildTasks(app, settings(false));
		const task = tasks[0]!;
		expect(task.quadrantSource).toBe('auto');
		expect(task.quadrant).not.toBe('q1');
		expect(task.manualQuadrant).toBe('q1');
	});

	it('ручной режим: раскладка по ручному квадранту', async () => {
		const app = seedNoteApp(true);
		const tasks = await new TaskStore().buildTasks(app, settings(true));
		const task = tasks[0]!;
		expect(task.quadrant).toBe('q1');
		expect(task.quadrantSource).toBe('manual');
	});
});

describe('T043: индикатор-зазор DnD и ограничение по домену (§5.17)', () => {
	it('нижняя половина карточки N и верхняя N+1 дают одну линию в gap', async () => {
		const { showDropGap, hideDropGap } = await import('../src/ui/task-card.js');
		const container = document.createElement('div');
		container.className = 'task-matrix-list';
		container.style.rowGap = '8px';
		const cardA = document.createElement('div');
		const cardB = document.createElement('div');
		container.appendChild(cardA);
		container.appendChild(cardB);
		document.body.appendChild(container);
		const rect = (top: number, bottom: number): DOMRect =>
			({ top, bottom, left: 0, right: 100, width: 100, height: bottom - top, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
		container.getBoundingClientRect = () => rect(0, 200);
		cardA.getBoundingClientRect = () => rect(0, 40);
		cardB.getBoundingClientRect = () => rect(48, 88);

		showDropGap(cardA, false);
		const indicator = container.querySelector<HTMLElement>('.task-matrix-drop-indicator')!;
		expect(indicator.classList.contains('task-matrix-drop-indicator--active')).toBe(true);
		const afterA = indicator.style.top;
		hideDropGap(cardA);

		showDropGap(cardB, true);
		expect(container.querySelectorAll('.task-matrix-drop-indicator')).toHaveLength(1);
		expect(indicator.style.top).toBe(afterA);
		expect(indicator.getAttribute('data-position')).toBe('before');
		// Никаких рамок карточек как индикатора.
		expect(cardA.className).not.toContain('drop-before');
		expect(cardB.className).not.toContain('drop-after');
	});

	it('при группировке по доменам карточка чужого домена не показывает зазор', () => {
		const root = document.createElement('div');
		document.body.appendChild(root);
		const work = makeTask({ id: 'note:Tasks/Work/A.md', filePath: 'Tasks/Work/A.md', domain: 'Work' });
		const work2 = makeTask({ id: 'note:Tasks/Work/B.md', filePath: 'Tasks/Work/B.md', domain: 'Work', displayTitle: 'B' });
		const home = makeTask({ id: 'note:Tasks/Home/C.md', filePath: 'Tasks/Home/C.md', domain: 'Home', displayTitle: 'C' });
		const state = initialViewState({
			view: { showQuadrants: false, groupByDomain: true, activeTab: 'active', manualOrder: true },
		});
		renderDashboard(root, {
			tasks: [work, work2, home],
			state,
			hasRoot: true,
			cardActions: { onDropTask: vi.fn() },
		});
		const cards = Array.from(root.querySelectorAll<HTMLElement>('.task-matrix-card'));
		const workCard = cards.find((c) => c.getAttribute('data-id') === work.id)!;
		const otherWork = cards.find((c) => c.getAttribute('data-id') === work2.id)!;
		const homeCard = cards.find((c) => c.getAttribute('data-id') === home.id)!;
		workCard.classList.add('task-matrix-card--dragging');

		homeCard.dispatchEvent(new Event('dragover', { bubbles: true, cancelable: true }));
		expect(root.querySelector('.task-matrix-drop-indicator--active')).toBeNull();

		otherWork.dispatchEvent(new Event('dragover', { bubbles: true, cancelable: true }));
		expect(root.querySelector('.task-matrix-drop-indicator--active')).not.toBeNull();
	});
});
