import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { App, View, WorkspaceLeaf, type PluginManifest } from 'obsidian';

vi.mock('obsidian', async (importOriginal) => {
	const actual = await importOriginal<Record<string, unknown>>();
	class View {
		app: App | null = null;
		containerEl: HTMLElement = document.createElement('div');
		constructor(leaf: { app?: App | null }) {
			this.app = leaf.app ?? null;
		}
	}
	class ItemView extends View {
		contentEl: HTMLElement = document.createElement('div');
	}
	return { ...actual, View, ItemView };
});
import TaskMatrixPlugin from '../../src/main/index.js';
import { TaskMatrixView } from '../../src/view/task-matrix-view.js';
import { DEFAULT_SETTINGS } from '../../src/model/defaults.js';
import { TaskStore } from '../../src/data/task-store.js';
import { openDashboard } from '../../src/commands/open-dashboard.js';
import { getLocale } from '../../src/i18n/index.js';

const registeredViews = new Map<string, (leaf: WorkspaceLeaf) => View>();
const commands: Array<{ id: string; name: string; callback?: () => unknown }> = [];
const ribbonCalls: Array<[string, string]> = [];

function installWorkspaceLeafSupport(app: App): WorkspaceLeaf {
	const leaf = new WorkspaceLeaf() as WorkspaceLeaf & {
		view: any;
		app: App;
		setViewState: (state: { type: string }) => Promise<void>;
	};
	leaf.app = app;

	leaf.setViewState = async (state: { type: string }): Promise<void> => {
		const creator = registeredViews.get(state.type);
		if (creator) {
			leaf.view = creator(leaf);
		}
	};

	(app.workspace as any).getLeaf = (): WorkspaceLeaf => leaf;
	(app.workspace as any).revealLeaf = async (): Promise<void> => undefined;
	(app.workspace as any).detachLeavesOfType = (): void => undefined;
	(app.workspace as any).iterateAllLeaves = (cb: (leaf: WorkspaceLeaf) => void): void => {
		cb(leaf);
	};

	return leaf;
}

function createPlugin(app: App): TaskMatrixPlugin {
	const manifest: PluginManifest = {
		id: 'task-matrix',
		name: 'Auto Eisenhower Matrix',
		version: '0.1.0',
		author: 'test',
		minAppVersion: '1.13.0',
		description: 'test',
	};
	const plugin = new TaskMatrixPlugin(app, manifest);

	(plugin as any).registerView = (type: string, creator: (leaf: WorkspaceLeaf) => View): void => {
		registeredViews.set(type, creator);
	};

	(plugin as any).addCommand = (
		command: { id: string; name: string; callback?: () => unknown },
	): unknown => {
		commands.push(command);
		return command;
	};

	(plugin as any).addRibbonIcon = (icon: string, title: string): HTMLElement => {
		ribbonCalls.push([icon, title]);
		return document.createElement('div');
	};

	(plugin as any).loadData = async (): Promise<unknown> => undefined;

	return plugin;
}

describe('plugin — подключение (§6.5, FR-22)', () => {
	let app: App;
	let plugin: TaskMatrixPlugin;

	beforeEach(() => {
		app = new App();
		plugin = createPlugin(app);
		registeredViews.clear();
		commands.length = 0;
		ribbonCalls.length = 0;
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('onload загружает настройки и инициализирует i18n', async () => {
		await plugin.onload();

		expect(plugin.settings).toEqual(DEFAULT_SETTINGS);
		expect(plugin.store).toBeInstanceOf(TaskStore);
		expect(['en', 'ru']).toContain(getLocale());
	});

	it('onload регистрирует вид task-matrix-view', async () => {
		await plugin.onload();

		expect(registeredViews.has('task-matrix-view')).toBe(true);

		const fakeLeaf = new WorkspaceLeaf();
		const view = registeredViews.get('task-matrix-view')!(fakeLeaf);
		expect(view).toBeInstanceOf(TaskMatrixView);
		expect(view.getViewType()).toBe('task-matrix-view');
		expect(view.getDisplayText()).toBe('Auto Eisenhower Matrix');
	});

	it('onload регистрирует команду open-dashboard', async () => {
		await plugin.onload();

		const command = commands.find((c) => c.id === 'open-dashboard');
		expect(command).toBeDefined();
		expect(command?.name).toBe('Open dashboard');
		expect(typeof command?.callback).toBe('function');
	});

	it('onload регистрирует команды add-task и open-completed (§6.5)', async () => {
		await plugin.onload();

		expect(commands.find((c) => c.id === 'add-task')).toBeDefined();
		expect(commands.find((c) => c.id === 'open-completed')).toBeDefined();
		expect(commands.find((c) => c.id === 'make-task')).toBeDefined();
		expect(commands.find((c) => c.id === 'insert-properties')).toBeDefined();
		expect(commands.find((c) => c.id === 'open-field-reference')).toBeDefined();
	});

	it('onload подписывается на delete/rename и дебаунсит события (§7.12, FR-22)', async () => {
		const vaultOn = vi.spyOn(app.vault, 'on');

		await plugin.onload();

		expect(vaultOn).toHaveBeenCalledWith('delete', expect.any(Function));
		expect(vaultOn).toHaveBeenCalledWith('rename', expect.any(Function));
	});

	it('onload добавляет ribbon-иконку layout-grid', async () => {
		await plugin.onload();

		expect(ribbonCalls.some(([icon]) => icon === 'layout-grid')).toBe(true);
	});

	it('onload подписывается на события vault и metadataCache', async () => {
		const vaultOn = vi.spyOn(app.vault, 'on');
		const cacheOn = vi.spyOn(app.metadataCache, 'on');

		await plugin.onload();

		expect(vaultOn).toHaveBeenCalledWith('modify', expect.any(Function));
		expect(cacheOn).toHaveBeenCalledWith('changed', expect.any(Function));
	});

	it('onunload отписывается от событий и открепляет листы вида', async () => {
		await plugin.onload();
		installWorkspaceLeafSupport(app); // detachLeavesOfType существует в рабочей области

		const vaultOff = vi.spyOn(app.vault, 'off');
		const cacheOff = vi.spyOn(app.metadataCache, 'off');
		const detach = vi.spyOn(app.workspace as any, 'detachLeavesOfType');

		plugin.onunload();

		expect(vaultOff).toHaveBeenCalledWith('modify', expect.any(Function));
		expect(cacheOff).toHaveBeenCalledWith('changed', expect.any(Function));
		expect(detach).toHaveBeenCalledWith('task-matrix-view');
	});

	it('open-dashboard берёт/создаёт лист, ставит тип вида и раскрывает лист', async () => {
		await plugin.onload();
		const leaf = installWorkspaceLeafSupport(app);

		const setViewStateSpy = vi.spyOn(leaf, 'setViewState');
		const revealSpy = vi.spyOn(
			app.workspace as unknown as { revealLeaf: (leaf: WorkspaceLeaf) => Promise<void> },
			'revealLeaf',
		);

		await openDashboard(app);

		expect(setViewStateSpy).toHaveBeenCalledWith({ type: 'task-matrix-view' });
		expect(revealSpy).toHaveBeenCalledWith(leaf);
		expect(leaf.view).toBeInstanceOf(TaskMatrixView);
	});

	it('open-dashboard вызывает refresh() вида, когда он не отложен', async () => {
		await plugin.onload();
		const leaf = installWorkspaceLeafSupport(app);

		const refreshSpy = vi.spyOn(TaskMatrixView.prototype, 'refresh');
		await openDashboard(app);

		expect(refreshSpy).toHaveBeenCalledTimes(1);
		expect(leaf.view).toBeInstanceOf(TaskMatrixView);
		refreshSpy.mockRestore();
	});

	it('отложенное представление: refresh не вызывается для постороннего вида', async () => {
		await plugin.onload();
		const leaf = installWorkspaceLeafSupport(app);

		const otherView = { refresh: vi.fn() } as unknown as TaskMatrixView;
		leaf.setViewState = async (): Promise<void> => undefined;
		leaf.view = otherView;

		await openDashboard(app);

		expect(otherView.refresh).not.toHaveBeenCalled();
		expect(leaf.view).toBe(otherView);
	});
});
