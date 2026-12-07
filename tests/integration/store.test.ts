import { describe, expect, it, beforeEach, vi } from 'vitest';
import { App, EventRef, TFile, TFolder, type TAbstractFile } from 'obsidian';
import { TaskStore } from '../../src/data/task-store.js';
import type { TaskMatrixSettings } from '../../src/model/types.js';
import { DEFAULT_SETTINGS } from '../../src/model/defaults.js';

interface MockVault {
	abstractFileByPath: Map<string, TAbstractFile>;
	allLoadedFiles: TFile[];
}

function asMockVault(vault: App['vault']): MockVault {
	return vault as unknown as MockVault;
}

const TFileCtor = TFile as unknown as { new (path: string): TFile };
const TFolderCtor = TFolder as unknown as {
	new (path: string, parent?: TFolder | null): TFolder;
};

function file(path: string): TFile {
	return new TFileCtor(path);
}

function folder(path: string, parent: TFolder | null = null): TFolder {
	return new TFolderCtor(path, parent);
}

function addFolder(
	vault: MockVault,
	path: string,
	parent: TFolder | null = null,
): TFolder {
	const f = folder(path, parent);
	if (parent) parent.children.push(f);
	vault.abstractFileByPath.set(path, f);
	return f;
}

function addFile(
	vault: MockVault,
	path: string,
	parent: TFolder | null = null,
): TFile {
	const f = file(path);
	if (parent) parent.children.push(f);
	vault.abstractFileByPath.set(path, f);
	vault.allLoadedFiles.push(f);
	return f;
}

function settingsOver(
	overrides: Partial<TaskMatrixSettings> = {},
): TaskMatrixSettings {
	return { ...DEFAULT_SETTINGS, ...overrides } as unknown as TaskMatrixSettings;
}

// ISO-дата `days` дней от сегодняшней (тесты не зависят от реальной даты).
function isoDate(days: number): string {
	const d = new Date();
	d.setDate(d.getDate() + days);
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, '0');
	const day = String(d.getDate()).padStart(2, '0');
	return `${y}-${m}-${day}`;
}

function setupApp(): App {
	const app = new App();
	const vault = asMockVault(app.vault);

	const today = isoDate(0);
	const soon = isoDate(2);

	const root = addFolder(vault, 'Tasks');
	const work = addFolder(vault, 'Tasks/Work', root);

	addFile(vault, 'Tasks/Work/_domain.md', work);
	addFile(vault, 'Tasks/Work/Report.md', work);
	addFile(vault, 'Tasks/Work/Plan.md', work);
	addFile(vault, 'Tasks/Note.md', root); // файл в корне → домен inbox
	addFile(vault, 'Tasks/_draft.md', root);
	addFile(vault, 'Other/Outside.md');

	const frontmatter: Record<string, Record<string, unknown>> = {
		'Tasks/Work/_domain.md': {
			label: 'Work',
			weight: 2,
			subdomains: [
				{ id: 'bpms', label: 'BPMS', weight: 3 },
				{ id: 'fiction', label: 'Fiction', weight: 1 },
			],
			defaults: { priority: 'medium', effort: '30m', energy: 'low' },
		},
		'Tasks/Work/Report.md': {
			type: 'task',
			priority: 'high',
			due: today, // срочно (внутри urgentWithinDays)
			subdomain: 'bpms',
		},
		'Tasks/Work/Plan.md': { type: 'list' },
		'Tasks/Note.md': {},
	};
	app.metadataCache.getCache = (path: string) => {
		const data = frontmatter[path];
		return data ? { frontmatter: data } : null;
	};

	const bodies: Record<string, string> = {
		'Tasks/Work/Plan.md':
			`- [ ] [[Book]]\n  - Priority: low\n  - Due: ${soon}\n- [x] Done item\n  - Subdomain: fiction\n- [ ] Plain item`,
	};
	app.vault.read = async (file: TFile | string) => {
		const path = typeof file === 'string' ? file : file.path;
		return bodies[path] ?? '';
	};

	return app;
}

describe('store — buildTasks (§7.2, §7.3, §7.5, §7.7)', () => {
	let app: App;

	beforeEach(() => {
		app = setupApp();
	});

	it('собирает задачи из заметок и пунктов списка, пропускает `_domain.md` и вне корня', async () => {
		const store = new TaskStore();
		const tasks = await store.buildTasks(app, settingsOver());

		const paths = tasks.map((t) => t.filePath).sort();
		expect(paths).toEqual([
			'Tasks/Note.md',
			'Tasks/Work/Plan.md',
			'Tasks/Work/Plan.md',
			'Tasks/Work/Plan.md',
			'Tasks/Work/Report.md',
		]);
		expect(tasks.filter((t) => t.source === 'list')).toHaveLength(3);
		expect(tasks.filter((t) => t.source === 'note')).toHaveLength(2);
	});

	it('домен: первый сегмент, корень → inbox', async () => {
		const store = new TaskStore();
		const tasks = await store.buildTasks(app, settingsOver());
		const report = tasks.find((t) => t.filePath === 'Tasks/Work/Report.md');
		const note = tasks.find((t) => t.filePath === 'Tasks/Note.md');
		expect(report?.domain).toBe('Work');
		expect(note?.domain).toBe('inbox');
	});

	it('поддомен: свойство punta > frontmatter > второй сегмент; неизвестный — вес 0', async () => {
		const store = new TaskStore();
		const tasks = await store.buildTasks(app, settingsOver());
		const report = tasks.find((t) => t.filePath === 'Tasks/Work/Report.md');
		const done = tasks.find((t) => t.displayTitle === 'Done item');
		const plain = tasks.find((t) => t.displayTitle === 'Plain item');
		expect(report?.subdomain).toBe('bpms'); // frontmatter заметки
		expect(done?.subdomain).toBe('fiction'); // параметр пункта
		expect(plain?.subdomain).toBeUndefined(); // второго сегмента нет
	});

	it('наследование — параметр пункта сильнее defaults домена', async () => {
		const store = new TaskStore();
		const tasks = await store.buildTasks(app, settingsOver());
		const book = tasks.find((t) => t.displayTitle === 'Book');
		const plain = tasks.find((t) => t.displayTitle === 'Plain item');
		expect(book?.priority).toBe('low'); // параметр пункта
		expect(plain?.priority).toBe('medium'); // defaults домена
		expect(plain?.effort).toBe('30m'); // defaults домена
		expect(plain?.energy).toBe('low'); // defaults домена
	});

	it('статус пункта из чекбокса; завершённые в отдельную группу', async () => {
		const store = new TaskStore();
		const tasks = await store.buildTasks(app, settingsOver());
		const book = tasks.find((t) => t.displayTitle === 'Book');
		const done = tasks.find((t) => t.displayTitle === 'Done item');
		expect(book?.status).toBe('todo');
		expect(done?.status).toBe('done');
		const active = tasks.filter((t) => t.status !== 'done' && t.status !== 'canceled');
		const completed = tasks.filter((t) => t.status === 'done' || t.status === 'canceled');
		expect(active.map((t) => t.displayTitle)).toEqual([
			'Report',
			'Book',
			'Plain item',
			'Note',
		]);
		expect(completed.map((t) => t.displayTitle)).toEqual(['Done item']);
	});

	it('сортировка активных по оценке убыв.; веса домена/поддомена участвуют', async () => {
		const store = new TaskStore();
		const tasks = await store.buildTasks(app, settingsOver());
		const active = tasks.filter((t) => t.status !== 'done' && t.status !== 'canceled');
		const titles = active.map((t) => t.displayTitle);
		expect(titles[0]).toBe('Report'); // high + срочно + веса домена/поддомена
		// повторный вызов даёт тот же порядок (детерминизм)
		const tasks2 = await store.buildTasks(app, settingsOver());
		expect(
			tasks2.filter((t) => t.status !== 'done' && t.status !== 'canceled').map((t) => t.displayTitle),
		).toEqual(titles);
	});

	it('кэш path → {mtime, size, tasks}: повторный вызов использует кэш', async () => {
		const store = new TaskStore();
		await store.buildTasks(app, settingsOver());

		const cache = store['cache'];
		expect(cache.size).toBe(3); // Report.md, Plan.md, Note.md
		expect(cache.get('Tasks/Work/Report.md', 0, 0)).toBeDefined();
		expect(cache.get('Tasks/Work/Report.md', 999, 0)).toBeUndefined();
		expect(cache.get('Tasks/Work/Report.md', 0, 999)).toBeUndefined();
	});

	it('изменение mtime/size инвалидирует запись файла', async () => {
		const store = new TaskStore();
		await store.buildTasks(app, settingsOver());

		const reportFile = app.vault.getAbstractFileByPath(
			'Tasks/Work/Report.md',
		) as TFile;
		expect(store['cache'].get('Tasks/Work/Report.md', 0, 0)).toBeDefined();

		reportFile.stat.mtime = 1234567890;
		await store.buildTasks(app, settingsOver());

		expect(store['cache'].get('Tasks/Work/Report.md', 0, 0)).toBeUndefined();
		expect(store['cache'].get('Tasks/Work/Report.md', 1234567890, 0)).toBeDefined();
	});

	it('invalidateFile / invalidateAll очищают кэш', async () => {
		const store = new TaskStore();
		await store.buildTasks(app, settingsOver());
		expect(store['cache'].size).toBe(3);

		store.invalidateFile('Tasks/Work/Plan.md');
		expect(store['cache'].get('Tasks/Work/Plan.md', 0, 0)).toBeUndefined();
		expect(store['cache'].get('Tasks/Work/Report.md', 0, 0)).toBeDefined();

		store.invalidateAll();
		expect(store['cache'].size).toBe(0);
	});

	it('события хранилища с дебаунсом 250 мс уведомляют подписчика один раз за окно', async () => {
		vi.useFakeTimers();

		const changeHandlers: Array<() => void> = [];
		app.vault.on = (function (
			name: string,
			callback: (...args: unknown[]) => unknown,
		): EventRef {
			if (name === 'modify') changeHandlers.push(callback as () => void);
			return {} as unknown as EventRef;
		}) as unknown as App['vault']['on'];

		const store = new TaskStore();
		const unsubscribe = store.observe(app);
		const listener = vi.fn();
		store.onUpdate(listener);

		expect(listener).not.toHaveBeenCalled();

		changeHandlers[0]!();
		vi.advanceTimersByTime(249);
		expect(listener).not.toHaveBeenCalled();

		vi.advanceTimersByTime(1);
		expect(listener).toHaveBeenCalledTimes(1);

		// несколько событий в одном окне дебаунса → один вызов (итого 2)
		changeHandlers[0]!();
		changeHandlers[0]!();
		vi.advanceTimersByTime(1000);
		expect(listener).toHaveBeenCalledTimes(2);

		// отписка и новое событие — вызовов не добавляется
		const removeListener = store.onUpdate(listener);
		removeListener();
		unsubscribe();
		changeHandlers[0]!();
		vi.advanceTimersByTime(1000);
		expect(listener).toHaveBeenCalledTimes(2);

		vi.useRealTimers();
	});
});
