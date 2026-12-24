/**
 * T043: независимая проверка — DnD-зазор, домены, плоский порядок,
 * Ctrl/Cmd-предпросмотр и липкие заголовки (§5.4, §5.11, §5.17).
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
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

import { App, TFile, TFolder, type WorkspaceLeaf } from 'obsidian';

import { TaskMatrixView } from '../src/view/task-matrix-view.js';
import { TaskStore } from '../src/data/task-store.js';
import { renderDashboard } from '../src/view/render.js';
import { initialViewState } from '../src/view/state.js';
import { DEFAULT_SETTINGS } from '../src/model/defaults.js';
import { setLocale } from '../src/i18n/index.js';
import { canDropOn, hideAllDropGaps, hideDropGap, showDropGap } from '../src/ui/task-card.js';
import { scoreTask } from '../src/core/scoring.js';
import type { Quadrant, Task, TaskMatrixSettings } from '../src/model/types.js';

setLocale('en');

const TFileCtor = TFile as unknown as new (path: string) => TFile;
const css = readFileSync(join(process.cwd(), 'styles.css'), 'utf8');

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

interface SettingsOverrides {
	manualOrder?: boolean;
	groupByDomain?: boolean;
	showQuadrants?: boolean;
	scoring?: Partial<TaskMatrixSettings['scoring']>;
}

function settings(overrides: SettingsOverrides = {}): TaskMatrixSettings {
	const base = structuredClone(DEFAULT_SETTINGS);
	return {
		...base,
		tasksRoot: 'Tasks',
		scoring: { ...base.scoring, ...overrides.scoring },
		view: {
			...base.view,
			showQuadrants: overrides.showQuadrants ?? true,
			groupByDomain: overrides.groupByDomain ?? false,
			activeTab: 'active',
			manualOrder: overrides.manualOrder ?? false,
		},
	};
}

interface Harness {
	app: App;
	fms: Map<string, Record<string, unknown>>;
	writes: string[];
}

function createApp(
	paths: string[],
	domainFrontmatter: Record<string, Record<string, unknown>> = {},
): Harness {
	const app = new App();
	const fms = new Map<string, Record<string, unknown>>();
	const files = new Map<string, TFile>();
	const writes: string[] = [];
	for (const p of paths) {
		files.set(p, new TFileCtor(p));
		fms.set(p, { type: 'task' });
	}
	(app.vault as unknown as { getAbstractFileByPath: (p: string) => unknown })
		.getAbstractFileByPath = (p: string) => files.get(p) ?? null;
	const TFolderCtor = TFolder as unknown as new (path: string) => TFolder;
	const folderMap = new Map<string, TFolder>();
	const folderPaths = new Set<string>();
	for (const p of [...paths, ...Object.keys(domainFrontmatter)]) {
		const segments = p.split('/');
		for (let i = 1; i < segments.length; i++) folderPaths.add(segments.slice(0, i).join('/'));
	}
	for (const path of [...folderPaths].sort((a, b) => a.split('/').length - b.split('/').length)) {
		const folder = new TFolderCtor(path);
		folder.children = [];
		folderMap.set(path, folder);
		const parentPath = path.split('/').slice(0, -1).join('/');
		folderMap.get(parentPath)?.children.push(folder);
	}
	for (const [p, file] of files) {
		files.set(p, file);
		const parentPath = p.split('/').slice(0, -1).join('/');
		folderMap.get(parentPath)?.children.push(file);
	}
	const getAbstract = app.vault.getAbstractFileByPath.bind(app.vault);
	(app.vault as unknown as { getAbstractFileByPath: (p: string) => unknown })
		.getAbstractFileByPath = (p: string) => folderMap.get(p) ?? getAbstract(p);
	(app.vault as unknown as { allLoadedFiles: TFile[] }).allLoadedFiles = Array.from(
		files.values(),
	);
	(app.metadataCache as unknown as { getCache: (p: string) => unknown }).getCache = (
		p: string,
	) => {
		const fm = domainFrontmatter[p];
		return fm ? { frontmatter: fm } : null;
	};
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

interface ViewInternals {
	dropTask: (draggedId: string, target: Task, before: boolean) => Promise<void>;
	dropToQuadrant: (draggedId: string, quadrant: Quadrant) => Promise<void>;
	visualGroup: (task: Task, quadrant?: Quadrant, domainId?: string) => Task[];
	state: { manualOrder: boolean; groupByDomain: boolean; showQuadrants: boolean };
}

function internals(view: TaskMatrixView): ViewInternals {
	return view as unknown as ViewInternals;
}

async function openView(
	app: App,
	tasks: Task[],
	opts: SettingsOverrides & { persist?: () => void } = {},
): Promise<TaskMatrixView> {
	const store = new TaskStore();
	vi.spyOn(store, 'buildTasks').mockResolvedValue(tasks);
	const leaf = { app } as unknown as WorkspaceLeaf;
	const view = new TaskMatrixView(leaf, settings(opts), store, opts.persist);
	await (view as unknown as { onOpen: () => Promise<void> }).onOpen();
	return view;
}

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function listState(manualOrder: boolean, groupByDomain: boolean, showQuadrants = false) {
	return initialViewState({
		view: { showQuadrants, groupByDomain, activeTab: 'active', manualOrder },
	});
}

function mockRect(el: HTMLElement, top: number, bottom: number): void {
	el.getBoundingClientRect = () =>
		({
			top,
			bottom,
			left: 0,
			right: 200,
			width: 200,
			height: bottom - top,
			x: 0,
			y: top,
			toJSON: () => ({}),
		}) as DOMRect;
}

function dragoverOn(target: Element, clientY = 0): Event {
	const event = new MouseEvent('dragover', { bubbles: true, cancelable: true, clientY });
	Object.defineProperty(event, 'dataTransfer', { value: { dropEffect: '' } });
	target.dispatchEvent(event);
	return event;
}

function dropOn(target: Element, draggedId: string, clientY = 0): Event {
	const event = new MouseEvent('drop', { bubbles: true, cancelable: true, clientY });
	Object.defineProperty(event, 'dataTransfer', {
		value: {
			getData: (type: string): string =>
				type === 'application/x-task-matrix' || type === 'text/plain' ? draggedId : '',
		},
	});
	target.dispatchEvent(event);
	return event;
}

beforeEach(() => {
	document.body.replaceChildren();
	setLocale('en');
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

/* ------------------------------------------------------------------ */
/* 1. Индикатор-зазор (§5.17 п. 1)                                     */
/* ------------------------------------------------------------------ */

describe('T043: индикатор-зазор DnD (§5.17 п. 1)', () => {
	for (const [cls, gap] of [
		['task-matrix-list', 8],
		['task-matrix-quadrant-cards', 6],
		['task-matrix-domain-cards', 6],
	] as Array<[string, number]>) {
		it(`${cls}: нижняя половина A == верхняя половина B (одна линия в gap)`, () => {
			const container = document.createElement('div');
			container.className = cls;
			container.style.rowGap = `${gap}px`;
			const cardA = document.createElement('div');
			cardA.className = 'task-matrix-card';
			const cardB = document.createElement('div');
			cardB.className = 'task-matrix-card';
			container.append(cardA, cardB);
			document.body.appendChild(container);
			mockRect(container, 90, 300);
			mockRect(cardA, 100, 140);
			mockRect(cardB, 140 + gap, 180 + gap);

			showDropGap(cardA, false);
			const indicator = container.querySelector<HTMLElement>('.task-matrix-drop-indicator');
			expect(indicator).not.toBeNull();
			expect(indicator!.classList.contains('task-matrix-drop-indicator--active')).toBe(true);
			expect(indicator!.getAttribute('data-position')).toBe('after');
			const afterTop = indicator!.style.top;

			hideDropGap(cardA);
			expect(indicator!.classList.contains('task-matrix-drop-indicator--active')).toBe(false);

			showDropGap(cardB, true);
			expect(container.querySelectorAll('.task-matrix-drop-indicator')).toHaveLength(1);
			expect(indicator!.style.top).toBe(afterTop);
			expect(indicator!.getAttribute('data-position')).toBe('before');
			// линия в середине gap: (140 + gap/2) - containerTop - 1
			expect(Number.parseFloat(indicator!.style.top)).toBe(Math.round(140 + gap / 2 - 90 - 1));
			expect(cardA.className).not.toMatch(/drop-(before|after)/);
			expect(cardB.className).not.toMatch(/drop-(before|after)/);
		});
	}

	it('над первой — перед ней, после последней — после неё; одна на контейнер', () => {
		const container = document.createElement('div');
		container.className = 'task-matrix-list';
		container.style.rowGap = '8px';
		const cards = [0, 1, 2].map(() => {
			const el = document.createElement('div');
			el.className = 'task-matrix-card';
			return el;
		});
		container.append(...cards);
		document.body.appendChild(container);
		mockRect(container, 90, 400);
		mockRect(cards[0]!, 100, 140);
		mockRect(cards[1]!, 148, 188);
		mockRect(cards[2]!, 196, 236);

		showDropGap(cards[0]!, true);
		const indicator = container.querySelector<HTMLElement>('.task-matrix-drop-indicator')!;
		expect(indicator.getAttribute('data-position')).toBe('before');
		const beforeFirstTop = Number.parseFloat(indicator.style.top);
		// центр линии выше верхней границы первой карточки
		expect(beforeFirstTop + 1 + 90).toBeLessThan(100);

		hideAllDropGaps(document);
		expect(indicator.classList.contains('task-matrix-drop-indicator--active')).toBe(false);

		showDropGap(cards[2]!, false);
		expect(container.querySelectorAll('.task-matrix-drop-indicator')).toHaveLength(1);
		expect(indicator.getAttribute('data-position')).toBe('after');
		const afterLastTop = Number.parseFloat(indicator.style.top);
		expect(afterLastTop + 1 + 90).toBeGreaterThan(236);

		// повторные наведения не плодят индикаторы
		showDropGap(cards[1]!, false);
		showDropGap(cards[1]!, true);
		expect(container.querySelectorAll('.task-matrix-drop-indicator')).toHaveLength(1);
	});

	it('рамки карточек как индикатор удалены из CSS; индикатор — absolute-линия accent', () => {
		expect(css).not.toMatch(/task-matrix-card--drop-(before|after)/);
		expect(css).toMatch(
			/\.task-matrix-drop-indicator\s*\{[^}]*position:\s*absolute;[^}]*height:\s*2px;[^}]*background:\s*var\(--interactive-accent\);/,
		);
		expect(css).toMatch(
			/\.task-matrix-list,\s*\.task-matrix-quadrant-cards,\s*\.task-matrix-domain-cards\s*\{[^}]*position:\s*relative;/,
		);
	});

	it('отрендеренный список: dragover показывает один зазор без рамок; drop вызывает onDropTask и гасит индикатор', () => {
		const root = document.createElement('div');
		document.body.appendChild(root);
		const a = makeTask({ id: 'note:Tasks/Work/A.md', filePath: 'Tasks/Work/A.md' });
		const b = makeTask({
			id: 'note:Tasks/Work/B.md',
			filePath: 'Tasks/Work/B.md',
			displayTitle: 'B',
		});
		const onDropTask = vi.fn();
		renderDashboard(root, {
			tasks: [a, b],
			state: listState(true, false),
			hasRoot: true,
			cardActions: { onDropTask },
		});
		const cardA = root.querySelector<HTMLElement>(`.task-matrix-card[data-id="${a.id}"]`)!;
		const cardB = root.querySelector<HTMLElement>(`.task-matrix-card[data-id="${b.id}"]`)!;

		dragoverOn(cardA);
		expect(root.querySelectorAll('.task-matrix-drop-indicator')).toHaveLength(1);
		expect(root.querySelector('.task-matrix-drop-indicator--active')).not.toBeNull();
		expect(cardA.className).not.toMatch(/drop-(before|after)/);

		dragoverOn(cardB);
		expect(root.querySelectorAll('.task-matrix-drop-indicator')).toHaveLength(1);

		const drop = dropOn(cardB, a.id);
		expect(drop.defaultPrevented).toBe(true);
		expect(onDropTask).toHaveBeenCalledTimes(1);
		expect(onDropTask.mock.calls[0]![0]).toBe(a.id);
		expect(root.querySelector('.task-matrix-drop-indicator--active')).toBeNull();
	});

	it('верхняя/нижняя зоны показывают зазор у первой/последней карточки', () => {
		const root = document.createElement('div');
		document.body.appendChild(root);
		const a = makeTask({ id: 'note:Tasks/Work/A.md', filePath: 'Tasks/Work/A.md' });
		const b = makeTask({
			id: 'note:Tasks/Work/B.md',
			filePath: 'Tasks/Work/B.md',
			displayTitle: 'B',
		});
		const onDropTask = vi.fn();
		renderDashboard(root, {
			tasks: [a, b],
			state: listState(true, false),
			hasRoot: true,
			cardActions: { onDropTask },
		});
		const zones = Array.from(root.querySelectorAll<HTMLElement>('.task-matrix-drop-zone'));
		expect(zones).toHaveLength(2);
		const draggedId = 'note:Tasks/Work/Z.md';

		const overTop = dragoverOn(zones[0]!);
		expect(overTop.defaultPrevented).toBe(true);
		let indicator = root.querySelector<HTMLElement>('.task-matrix-drop-indicator--active');
		expect(indicator?.getAttribute('data-position')).toBe('before');
		zones[0]!.dispatchEvent(new Event('dragleave'));
		expect(root.querySelector('.task-matrix-drop-indicator--active')).toBeNull();

		dragoverOn(zones[1]!);
		indicator = root.querySelector<HTMLElement>('.task-matrix-drop-indicator--active');
		expect(indicator?.getAttribute('data-position')).toBe('after');

		dropOn(zones[0]!, draggedId);
		expect(onDropTask).toHaveBeenCalledWith(draggedId, expect.objectContaining({ id: a.id }), true);
		onDropTask.mockClear();
		dropOn(zones[1]!, draggedId);
		expect(onDropTask).toHaveBeenCalledWith(draggedId, expect.objectContaining({ id: b.id }), false);
	});

	it('пустая группа (квадрант без карточек) принимает бросок как зона', () => {
		const root = document.createElement('div');
		document.body.appendChild(root);
		const a = makeTask();
		const onDropTask = vi.fn();
		const onDropQuadrant = vi.fn();
		renderDashboard(root, {
			tasks: [a],
			state: listState(true, false, true),
			hasRoot: true,
			cardActions: { onDropTask, onDropQuadrant },
		});
		const q3 = root.querySelector<HTMLElement>('.task-matrix-quadrant[data-quadrant="q3"]')!;
		expect(q3.querySelector('.task-matrix-drop-zone')).toBeNull();
		const over = dragoverOn(q3);
		expect(over.defaultPrevented).toBe(true);
		expect(q3.classList.contains('task-matrix-quadrant--drop-target')).toBe(true);
		dropOn(q3, 'note:Tasks/Work/Z.md');
		expect(onDropQuadrant).toHaveBeenCalledWith('note:Tasks/Work/Z.md', 'q3');
	});
});

/* ------------------------------------------------------------------ */
/* 2. Домены (§5.17 п. 2)                                              */
/* ------------------------------------------------------------------ */

describe('T043: groupByDomain — cross-domain запрещён, same-domain разрешён (§5.17 п. 2)', () => {
	it('canDropOn: чужая группа data-drop-domain — false; своя и без группировки — true', () => {
		const root = document.createElement('div');
		document.body.appendChild(root);
		const dragged = document.createElement('div');
		dragged.className = 'task-matrix-card task-matrix-card--dragging';
		dragged.setAttribute('data-domain', 'Work');
		const group = document.createElement('div');
		group.setAttribute('data-drop-domain', 'Home');
		const target = document.createElement('div');
		group.appendChild(target);
		const plain = document.createElement('div');
		root.append(dragged, group, plain);

		expect(canDropOn(target)).toBe(false);
		expect(canDropOn(plain)).toBe(true);
		group.setAttribute('data-drop-domain', 'Work');
		expect(canDropOn(target)).toBe(true);
		const nestedOwn = document.createElement('div');
		nestedOwn.setAttribute('data-drop-domain', 'Work');
		const nestedTarget = document.createElement('div');
		nestedOwn.appendChild(nestedTarget);
		group.setAttribute('data-drop-domain', 'Home');
		group.appendChild(nestedOwn);
		expect(canDropOn(nestedTarget)).toBe(true);
	});

	it('список с группировкой: чужая карточка и чужая зона не принимают drop; своя — принимает', () => {
		const root = document.createElement('div');
		document.body.appendChild(root);
		const workA = makeTask({ id: 'note:Tasks/Work/A.md', filePath: 'Tasks/Work/A.md' });
		const workB = makeTask({
			id: 'note:Tasks/Work/B.md',
			filePath: 'Tasks/Work/B.md',
			domain: 'Work',
			displayTitle: 'B',
		});
		const homeC = makeTask({
			id: 'note:Tasks/Home/C.md',
			filePath: 'Tasks/Home/C.md',
			domain: 'Home',
			displayTitle: 'C',
		});
		const onDropTask = vi.fn();
		renderDashboard(root, {
			tasks: [workA, workB, homeC],
			state: listState(true, true),
			hasRoot: true,
			cardActions: { onDropTask },
		});
		const card = (id: string): HTMLElement =>
			root.querySelector<HTMLElement>(`.task-matrix-card[data-id="${id}"]`)!;
		const workACard = card(workA.id);
		const workBCard = card(workB.id);
		const homeCCard = card(homeC.id);
		workACard.classList.add('task-matrix-card--dragging');

		// чужая карточка
		const foreignOver = dragoverOn(homeCCard);
		expect(foreignOver.defaultPrevented).toBe(false);
		expect(root.querySelector('.task-matrix-drop-indicator--active')).toBeNull();

		// чужая зона (верх/низ блока Home)
		const homeZone = homeCCard
			.closest('.task-matrix-domain-cards')!
			.querySelector<HTMLElement>('.task-matrix-drop-zone')!;
		const foreignZoneOver = dragoverOn(homeZone);
		expect(foreignZoneOver.defaultPrevented).toBe(false);
		expect(root.querySelector('.task-matrix-drop-indicator--active')).toBeNull();

		dropOn(homeCCard, workA.id);
		dropOn(homeZone, workA.id);
		expect(onDropTask).not.toHaveBeenCalled();

		// своя карточка
		const ownOver = dragoverOn(workBCard);
		expect(ownOver.defaultPrevented).toBe(true);
		const activeIndicator = root.querySelector<HTMLElement>(
			'.task-matrix-domain-cards[data-drop-domain="Work"] .task-matrix-drop-indicator--active',
		);
		expect(activeIndicator).not.toBeNull();
		dropOn(workBCard, workA.id);
		expect(onDropTask).toHaveBeenCalledTimes(1);
		expect(onDropTask.mock.calls[0]![0]).toBe(workA.id);
	});

	it('матрица с группировкой: свой домен в другом квадранте — индикатор есть; чужой домен — нет', () => {
		const root = document.createElement('div');
		document.body.appendChild(root);
		const w1 = makeTask({ id: 'note:Tasks/Work/W1.md', filePath: 'Tasks/Work/W1.md', quadrant: 'q1' });
		const w3 = makeTask({
			id: 'note:Tasks/Work/W3.md',
			filePath: 'Tasks/Work/W3.md',
			domain: 'Work',
			displayTitle: 'W3',
			quadrant: 'q3',
		});
		const h1 = makeTask({
			id: 'note:Tasks/Home/H1.md',
			filePath: 'Tasks/Home/H1.md',
			domain: 'Home',
			displayTitle: 'H1',
			quadrant: 'q1',
		});
		const onDropTask = vi.fn();
		renderDashboard(root, {
			tasks: [w1, w3, h1],
			state: listState(true, true, true),
			hasRoot: true,
			cardActions: { onDropTask },
		});
		const card = (id: string): HTMLElement =>
			root.querySelector<HTMLElement>(`.task-matrix-card[data-id="${id}"]`)!;
		card(w1.id).classList.add('task-matrix-card--dragging');
		const homeGroup = card(h1.id).closest<HTMLElement>('.task-matrix-domain-cards')!;
		const workGroupQ3 = card(w3.id).closest<HTMLElement>('.task-matrix-domain-cards')!;

		dragoverOn(card(h1.id));
		expect(homeGroup.querySelector('.task-matrix-drop-indicator--active')).toBeNull();
		dropOn(card(h1.id), w1.id);
		expect(onDropTask).not.toHaveBeenCalled();

		dragoverOn(card(w3.id));
		expect(workGroupQ3.querySelector('.task-matrix-drop-indicator--active')).not.toBeNull();
		dropOn(card(w3.id), w1.id);
		expect(onDropTask).toHaveBeenCalledWith(
			w1.id,
			expect.objectContaining({ id: w3.id }),
			expect.any(Boolean),
		);
	});

	it('dropTask при groupByDomain: cross-domain отклонён (ни записей, ни ручного режима)', async () => {
		const { app, fms, writes } = createApp(['Tasks/Work/A.md', 'Tasks/Home/B.md']);
		const a = makeTask({ id: 'note:Tasks/Work/A.md', filePath: 'Tasks/Work/A.md', quadrant: 'q1' });
		const b = makeTask({
			id: 'note:Tasks/Home/B.md',
			filePath: 'Tasks/Home/B.md',
			domain: 'Home',
			displayTitle: 'B',
			quadrant: 'q3',
		});
		const persist = vi.fn();
		const view = await openView(app, [a, b], {
			groupByDomain: true,
			showQuadrants: true,
			persist,
		});
		await internals(view).dropTask(a.id, b, true);
		await flush();
		expect(writes).toHaveLength(0);
		expect(fms.get('Tasks/Work/A.md')).toEqual({ type: 'task' });
		expect(internals(view).state.manualOrder).toBe(false);
		expect(persist).not.toHaveBeenCalled();
	});

	it('dropTask при groupByDomain: same-domain бросок в другой квадрант разрешён', async () => {
		const { app, fms } = createApp(['Tasks/Work/A.md', 'Tasks/Work/C.md']);
		const a = makeTask({ id: 'note:Tasks/Work/A.md', filePath: 'Tasks/Work/A.md', quadrant: 'q1' });
		const c = makeTask({
			id: 'note:Tasks/Work/C.md',
			filePath: 'Tasks/Work/C.md',
			domain: 'Work',
			displayTitle: 'C',
			quadrant: 'q3',
		});
		const persist = vi.fn();
		const view = await openView(app, [a, c], {
			groupByDomain: true,
			showQuadrants: true,
			persist,
		});
		await internals(view).dropTask(a.id, c, true);
		await flush();
		const fm = fms.get('Tasks/Work/A.md')!;
		expect(fm.quadrant).toBe('q3');
		expect(typeof fm.boost).toBe('number');
		expect(internals(view).state.manualOrder).toBe(true);
		expect(persist).toHaveBeenCalled();
	});

	it('dropTask без группировки: cross-domain в плоском списке разрешён (boost, без quadrant)', async () => {
		const { app, fms } = createApp(['Tasks/Work/A.md', 'Tasks/Home/B.md']);
		const a = makeTask({ id: 'note:Tasks/Work/A.md', filePath: 'Tasks/Work/A.md', quadrant: 'q1' });
		const b = makeTask({
			id: 'note:Tasks/Home/B.md',
			filePath: 'Tasks/Home/B.md',
			domain: 'Home',
			displayTitle: 'B',
			quadrant: 'q1',
		});
		const view = await openView(app, [a, b], {
			groupByDomain: false,
			showQuadrants: false,
		});
		await internals(view).dropTask(a.id, b, false);
		await flush();
		const fm = fms.get('Tasks/Work/A.md')!;
		expect('quadrant' in fm).toBe(false);
		expect(typeof fm.boost).toBe('number');
	});
});

/* ------------------------------------------------------------------ */
/* 3. Плоский вид: visualGroup, порядок, boost с весами (§5.17 п. 3)    */
/* ------------------------------------------------------------------ */

describe('T043: плоский вид — visualGroup, порядок и boost с весами доменов (§5.17 п. 3)', () => {
	const zeroScoring = { effortExponent: 0, energyStrength: 0 };

	function scoreOf(
		cfg: TaskMatrixSettings,
		priority: string,
		boost = 0,
		weights: { domainWeight?: number; subdomainWeight?: number } = {},
	): number {
		return scoreTask(
			{
				priority,
				boost,
				domainWeight: weights.domainWeight ?? 0,
				subdomainWeight: weights.subdomainWeight ?? 0,
				listWeight: 0,
			},
			cfg,
			new Date(),
		).score;
	}

	it('visualGroup: список без группировки — все активные; группировка — домен; матрица — квадрант + домен', async () => {
		const { app } = createApp(['Tasks/Work/A.md', 'Tasks/Home/B.md', 'Tasks/Work/C.md']);
		const a = makeTask({ id: 'note:Tasks/Work/A.md', filePath: 'Tasks/Work/A.md', domain: 'Work', quadrant: 'q1' });
		const b = makeTask({
			id: 'note:Tasks/Home/B.md',
			filePath: 'Tasks/Home/B.md',
			domain: 'Home',
			displayTitle: 'B',
			quadrant: 'q3',
		});
		const c = makeTask({
			id: 'note:Tasks/Work/C.md',
			filePath: 'Tasks/Work/C.md',
			domain: 'Work',
			displayTitle: 'C',
			quadrant: 'q4',
		});

		const flat = await openView(app, [a, b, c], {
			showQuadrants: false,
			groupByDomain: false,
			manualOrder: true,
		});
		// плоский список не режет по квадранту/домену
		expect(internals(flat).visualGroup(a).map((t) => t.id)).toEqual([a.id, b.id, c.id]);
		expect(internals(flat).visualGroup(a, 'q3', 'Home').map((t) => t.id)).toEqual([
			a.id,
			b.id,
			c.id,
		]);

		const groupedList = await openView(app, [a, b, c], {
			showQuadrants: false,
			groupByDomain: true,
			manualOrder: true,
		});
		expect(internals(groupedList).visualGroup(a).map((t) => t.id)).toEqual([a.id, c.id]);

		const matrix = await openView(app, [a, b, c], {
			showQuadrants: true,
			groupByDomain: true,
			manualOrder: true,
		});
		expect(internals(matrix).visualGroup(a).map((t) => t.id)).toEqual([a.id]);
		expect(internals(matrix).visualGroup(a, 'q4', 'Work').map((t) => t.id)).toEqual([c.id]);
		expect(internals(matrix).visualGroup(a, 'q1', 'Home').map((t) => t.id)).toEqual([]);
	});

	it('плоский список: boost учитывает вес домена и поддомена соседей', async () => {
		const domainFm = {
			'Tasks/Home/_domain.md': {
				weight: 5,
				subdomains: [{ id: 'repair', label: 'repair', weight: 3 }],
			},
		};
		const { app, fms } = createApp(
			['Tasks/Home/H1.md', 'Tasks/Work/W2.md', 'Tasks/Work/W1.md'],
			domainFm,
		);
		const h1 = makeTask({
			id: 'note:Tasks/Home/H1.md',
			filePath: 'Tasks/Home/H1.md',
			domain: 'Home',
			subdomain: 'repair',
			displayTitle: 'H1',
			priority: 'low',
		});
		const w2 = makeTask({
			id: 'note:Tasks/Work/W2.md',
			filePath: 'Tasks/Work/W2.md',
			domain: 'Work',
			displayTitle: 'W2',
			priority: 'medium',
		});
		const w1 = makeTask({
			id: 'note:Tasks/Work/W1.md',
			filePath: 'Tasks/Work/W1.md',
			domain: 'Work',
			displayTitle: 'W1',
			priority: 'low',
		});
		const cfg = settings({
			showQuadrants: false,
			groupByDomain: false,
			manualOrder: true,
			scoring: zeroScoring,
		});
		const view = await openView(app, [h1, w2, w1], {
			showQuadrants: false,
			groupByDomain: false,
			manualOrder: true,
			scoring: zeroScoring,
		});
		await internals(view).dropTask(w1.id, w2, true);
		await flush();
		// H1 = 5 (low) + 5 (домен) + 3 (поддомен) = 13; W2 = 12.
		// target = 12.5, base W1 = 5 -> boost = 7.5.
		const fm = fms.get('Tasks/Work/W1.md')!;
		expect(fm.boost).toBeCloseTo(7.5, 2);
		const boosted = Number(fm.boost);
		expect(scoreOf(cfg, 'low', boosted)).toBeGreaterThan(scoreOf(cfg, 'medium', 0));
		expect(scoreOf(cfg, 'low', boosted)).toBeLessThan(
			scoreOf(cfg, 'low', 0, { domainWeight: 5, subdomainWeight: 3 }),
		);
	});

	it('плоский список при дефолтном скоринге: бросок «вверх» ставит задачу между соседями, а не в конец', async () => {
		const { app, fms } = createApp(['Tasks/Work/H.md', 'Tasks/Work/M.md', 'Tasks/Work/L.md']);
		const h = makeTask({
			id: 'note:Tasks/Work/H.md',
			filePath: 'Tasks/Work/H.md',
			displayTitle: 'H',
			priority: 'high',
		});
		const m = makeTask({
			id: 'note:Tasks/Work/M.md',
			filePath: 'Tasks/Work/M.md',
			displayTitle: 'M',
			priority: 'medium',
		});
		const l = makeTask({
			id: 'note:Tasks/Work/L.md',
			filePath: 'Tasks/Work/L.md',
			displayTitle: 'L',
			priority: 'low',
		});
		const cfg = settings({ showQuadrants: false, groupByDomain: false, manualOrder: true });
		const view = await openView(app, [h, m, l], {
			showQuadrants: false,
			groupByDomain: false,
			manualOrder: true,
		});
		// L встаёт перед M (между H и M)
		await internals(view).dropTask(l.id, m, true);
		await flush();
		const fm = fms.get('Tasks/Work/L.md')!;
		const boosted = Number(fm.boost);
		const sL = scoreOf(cfg, 'low', boosted);
		const sH = scoreOf(cfg, 'high', 0);
		const sM = scoreOf(cfg, 'medium', 0);
		expect(sL).toBeLessThan(sH);
		expect(sL).toBeGreaterThan(sM);
	});
});

/* ------------------------------------------------------------------ */
/* 4. Ctrl/Cmd-предпросмотр (§5.4, §5.17 п. 4)                         */
/* ------------------------------------------------------------------ */

describe('T043: Ctrl/Cmd-предпросмотр — антидребезг и сброс (§5.17 п. 4)', () => {
	function previewApp(): { app: App; trigger: ReturnType<typeof vi.spyOn> } {
		const app = new App();
		const file = new TFileCtor('Tasks/Work/A.md');
		const vault = app.vault as unknown as {
			getAbstractFileByPath: (p: string) => unknown;
			getAllLoadedFiles: () => TFile[];
		};
		vault.getAbstractFileByPath = () => file;
		vault.getAllLoadedFiles = () => [file];
		const trigger = vi.spyOn(app.workspace, 'trigger');
		return { app, trigger };
	}

	it('заметка: один hover-link на наведение; mouseleave/scroll/Escape сбрасывают', async () => {
		const { app, trigger } = previewApp();
		const task = makeTask({ id: 'note:Tasks/Work/A.md', filePath: 'Tasks/Work/A.md' });
		const view = await openView(app, [task], {
			showQuadrants: false,
			groupByDomain: false,
			manualOrder: true,
		});
		const card = view.contentEl.querySelector<HTMLElement>('.task-matrix-card')!;

		card.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
		expect(trigger).not.toHaveBeenCalled();

		card.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, ctrlKey: true }));
		card.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, ctrlKey: true }));
		card.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, metaKey: true }));
		expect(trigger).toHaveBeenCalledTimes(1);
		const [name, payload] = trigger.mock.calls[0] as [string, Record<string, unknown>];
		expect(name).toBe('hover-link');
		expect(payload).toMatchObject({
			source: 'task-matrix',
			targetEl: card,
			linktext: 'Tasks/Work/A.md',
			sourcePath: 'Tasks/Work/A.md',
		});

		card.dispatchEvent(new MouseEvent('mouseleave'));
		card.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, ctrlKey: true }));
		expect(trigger).toHaveBeenCalledTimes(2);

		document.dispatchEvent(new Event('scroll'));
		card.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, ctrlKey: true }));
		expect(trigger).toHaveBeenCalledTimes(3);

		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		card.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, ctrlKey: true }));
		expect(trigger).toHaveBeenCalledTimes(4);
	});

	it('смена карточки: hover A, уход, hover B — второй hover-link на B', async () => {
		const { app, trigger } = previewApp();
		const a = makeTask({ id: 'note:Tasks/Work/A.md', filePath: 'Tasks/Work/A.md' });
		const b = makeTask({
			id: 'note:Tasks/Work/B.md',
			filePath: 'Tasks/Work/B.md',
			displayTitle: 'B',
		});
		const view = await openView(app, [a, b], {
			showQuadrants: false,
			groupByDomain: false,
			manualOrder: true,
		});
		const cards = Array.from(view.contentEl.querySelectorAll<HTMLElement>('.task-matrix-card'));
		const cardA = cards.find((c) => c.getAttribute('data-id') === a.id)!;
		const cardB = cards.find((c) => c.getAttribute('data-id') === b.id)!;

		cardA.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, ctrlKey: true }));
		cardA.dispatchEvent(new MouseEvent('mouseleave'));
		cardB.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, ctrlKey: true }));
		expect(trigger).toHaveBeenCalledTimes(2);
		const second = trigger.mock.calls[1] as [string, Record<string, unknown>];
		expect(second[1].targetEl).toBe(cardB);
	});

	it('пункт списка: один поповер на наведение; mouseleave/scroll/Escape сбрасывают', async () => {
		const app = new App();
		const file = new TFileCtor('Tasks/Work/A.md');
		(app.vault as unknown as { getAbstractFileByPath: (p: string) => unknown })
			.getAbstractFileByPath = () => file;
		(app.vault as unknown as { getAllLoadedFiles: () => TFile[] }).getAllLoadedFiles = () => [file];
		const task = makeTask({
			id: 'list:Tasks/Work/A.md#tm-1',
			source: 'list',
			filePath: 'Tasks/Work/A.md',
			displayTitle: 'Item',
			description: 'Only this item description',
		});
		const view = await openView(app, [task], {
			showQuadrants: false,
			groupByDomain: false,
			manualOrder: true,
		});
		const card = view.contentEl.querySelector<HTMLElement>('.task-matrix-card')!;

		vi.useFakeTimers();
		card.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, ctrlKey: true }));
		card.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, ctrlKey: true }));
		card.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, metaKey: true }));
		expect(document.querySelectorAll('.task-matrix-preview-popover')).toHaveLength(1);

		card.dispatchEvent(new MouseEvent('mouseleave'));
		vi.advanceTimersByTime(200);
		expect(document.querySelector('.task-matrix-preview-popover')).toBeNull();
		card.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, ctrlKey: true }));
		expect(document.querySelectorAll('.task-matrix-preview-popover')).toHaveLength(1);

		document.dispatchEvent(new Event('scroll'));
		expect(document.querySelector('.task-matrix-preview-popover')).toBeNull();
		card.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, ctrlKey: true }));
		expect(document.querySelectorAll('.task-matrix-preview-popover')).toHaveLength(1);

		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		expect(document.querySelector('.task-matrix-preview-popover')).toBeNull();
		card.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, ctrlKey: true }));
		expect(document.querySelectorAll('.task-matrix-preview-popover')).toHaveLength(1);
	});
});

/* ------------------------------------------------------------------ */
/* 5. Липкие заголовки без щели (§5.11, §5.17 п. 5)                    */
/* ------------------------------------------------------------------ */

describe('T043: липкие заголовки без щели (§5.11, §5.17 п. 5)', () => {
	it('CSS: padding-top: 0 у .view-content.task-matrix-view, margin-top панели 12px', () => {
		expect(css).toMatch(/\.view-content\.task-matrix-view\s*\{[^}]*padding-top:\s*0;/);
		expect(css).toMatch(/\.task-matrix-panel\s*\{[^}]*margin-top:\s*12px;/);
		expect(css).not.toMatch(/(?<![.\w-])\.task-matrix-view\s*\{[^}]*padding-top:/);
	});

	it('заголовки квадранта и домена: sticky, top 0 / 31px, непрозрачный фон и нижняя граница', () => {
		expect(css).toMatch(
			/\.task-matrix-quadrant-title\s*\{[^}]*position:\s*sticky;[^}]*top:\s*0;[^}]*background:\s*var\(--background-secondary\);[^}]*border-bottom:\s*1px solid var\(--background-modifier-border\);/,
		);
		expect(css).toMatch(
			/\.task-matrix-domain-title\s*\{[^}]*position:\s*sticky;[^}]*top:\s*0;[^}]*background:\s*var\(--background-primary\);[^}]*border-bottom:\s*1px solid var\(--background-modifier-border\);/,
		);
		expect(css).toMatch(
			/\.task-matrix-quadrant \.task-matrix-domain-title\s*\{[^}]*top:\s*31px;[^}]*background:\s*var\(--background-secondary\);/,
		);
	});

	it('вид: contentEl — task-matrix-view, панель первым ребёнком, вложенный домен под квадрантом', async () => {
		const { app } = createApp(['Tasks/Work/A.md']);
		const view = await openView(app, [makeTask()], { showQuadrants: true, groupByDomain: true });
		expect(view.contentEl.classList.contains('task-matrix-view')).toBe(true);
		const firstChild = view.contentEl.firstElementChild as HTMLElement | null;
		expect(firstChild?.classList.contains('task-matrix-panel')).toBe(true);
		expect(view.contentEl.querySelector('.task-matrix-content')).not.toBeNull();
		expect(view.contentEl.querySelector('.task-matrix-quadrant-title')).not.toBeNull();
		expect(view.contentEl.querySelector('.task-matrix-quadrant .task-matrix-domain-title')).not.toBeNull();
	});
});
