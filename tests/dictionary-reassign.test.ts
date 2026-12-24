/**
 * T034: удаление записи словаря с переназначением задач и сброс словаря
 * (§5.2 п. 7–9).
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App, TFile, TFolder, type Plugin } from 'obsidian';

import { DEFAULT_SETTINGS } from '../src/model/defaults.js';
import type { TaskMatrixSettings } from '../src/model/types.js';
import { setLocale, t } from '../src/i18n/index.js';
import { TaskMatrixSettingTab } from '../src/settings/task-matrix-tab.js';
import { DEFAULT_PRIORITIES } from '../src/settings/dictionaries.js';
import {
	findTasksUsingValue,
	reassignTasks,
} from '../src/settings/dictionary-reassign.js';

const makeFolder = (path: string): TFolder =>
	new (TFolder as unknown as new (path: string) => TFolder)(path);
const makeFile = (path: string): TFile =>
	new (TFile as unknown as new (path: string) => TFile)(path);

function seedTask(priority = 'high', energy = 'low'): {
	app: App;
	fm: Record<string, unknown>;
} {
	const app = new App();
	const root = makeFolder('Tasks');
	const work = makeFolder('Tasks/Work');
	const file = makeFile('Tasks/Work/A.md');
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
	const fm: Record<string, unknown> = { type: 'task', priority, energy };
	(app.metadataCache as unknown as {
		getCache: (path: string) => unknown;
	}).getCache = (path: string) =>
		path === file.path ? { frontmatter: fm } : null;
	(app as unknown as { fileManager: unknown }).fileManager = {
		processFrontMatter: async (
			_f: TFile,
			callback: (frontmatter: Record<string, unknown>) => void,
		): Promise<void> => {
			callback(fm);
		},
	};
	return { app, fm };
}

function createTab(
	app: App,
	settings: Partial<TaskMatrixSettings> = {},
): { tab: TaskMatrixSettingTab; plugin: Plugin & { settings: TaskMatrixSettings } } {
	const plugin = {
		settings: { ...structuredClone(DEFAULT_SETTINGS), ...settings },
		saveData: async (): Promise<void> => undefined,
	} as unknown as Plugin & { settings: TaskMatrixSettings };
	return { tab: new TaskMatrixSettingTab(app, plugin), plugin };
}

const wait = (ms = 40): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

beforeEach(() => setLocale('en'));

afterEach(() => {
	document.body.replaceChildren();
	setLocale('en');
});

describe('T034: поиск и переназначение задач', () => {
	it('findTasksUsingValue находит задачи с удаляемым значением', async () => {
		const { app } = seedTask('high');
		const settings = structuredClone(DEFAULT_SETTINGS);
		const found = await findTasksUsingValue(app, settings, 'priority', 'high');
		expect(found).toHaveLength(1);
		expect(found[0]?.displayTitle).toBe('A');
		const unused = await findTasksUsingValue(app, settings, 'priority', 'low');
		expect(unused).toHaveLength(0);
	});

	it('reassignTasks пишет новое значение в frontmatter заметки', async () => {
		const { app, fm } = seedTask('high');
		const settings = structuredClone(DEFAULT_SETTINGS);
		const tasks = await findTasksUsingValue(app, settings, 'priority', 'high');
		await reassignTasks(app, tasks, 'priority', 'medium');
		expect(fm.priority).toBe('medium');
	});
});

describe('T034: удаление записи словаря в настройках', () => {
	it('используемое значение: диалог, «автоматически» переназначает на ближайшее', async () => {
		const { app, fm } = seedTask('high');
		const { tab, plugin } = createTab(app);

		await tab.deleteEntry('priorities', 0);
		expect(document.querySelector('.task-matrix-dictionary-delete')).not.toBeNull();
		expect(document.querySelector('.task-matrix-modal-error')).toBeNull();
		expect(plugin.settings.priorities.some((def) => def.id === 'high')).toBe(true);

		(document.querySelector('.task-matrix-modal-auto') as HTMLElement).click();
		await wait();

		expect(fm.priority).toBe('medium');
		expect(plugin.settings.priorities.some((def) => def.id === 'high')).toBe(false);
		expect(document.querySelector('.task-matrix-dictionary-delete')).toBeNull();
	});

	it('используемое значение: «вручную» даёт селект задач с ближайшим по умолчанию', async () => {
		const { app, fm } = seedTask('high');
		const { tab, plugin } = createTab(app);

		await tab.deleteEntry('priorities', 0);
		(document.querySelector('.task-matrix-modal-manual') as HTMLElement).click();

		const select = document.querySelector(
			'.task-matrix-dictionary-reassign-select',
		) as HTMLSelectElement;
		expect(select).not.toBeNull();
		expect(select.value).toBe('medium');
		select.value = 'low';
		(document.querySelector('.task-matrix-modal-submit') as HTMLElement).click();
		await wait();

		expect(fm.priority).toBe('low');
		expect(plugin.settings.priorities.some((def) => def.id === 'high')).toBe(false);
	});

	it('отмена в диалоге не удаляет запись и не меняет задачи', async () => {
		const { app, fm } = seedTask('high');
		const { tab, plugin } = createTab(app);

		await tab.deleteEntry('priorities', 0);
		(document.querySelector('.task-matrix-modal-cancel') as HTMLElement).click();

		expect(document.querySelector('.task-matrix-dictionary-delete')).toBeNull();
		expect(plugin.settings.priorities.some((def) => def.id === 'high')).toBe(true);
		expect(fm.priority).toBe('high');
	});

	it('последняя запись словаря: значение в задачах очищается', async () => {
		const { app, fm } = seedTask('high');
		const { tab, plugin } = createTab(app, {
			priorities: [{ id: 'high', score: 20 }],
		});

		await tab.deleteEntry('priorities', 0);
		await wait();

		expect(plugin.settings.priorities).toHaveLength(0);
		expect('priority' in fm).toBe(false);
	});

	it('«Сбросить» возвращает дефолтные записи; строка действия в настройках это делает', async () => {
		const { app } = seedTask('high');
		const { tab, plugin } = createTab(app, {
			priorities: [{ id: 'custom', score: 3 }],
		});

		const definition = tab
			.getSettingDefinitions()
			.find(
				(entry) =>
					(entry as { name?: string }).name ===
					`${t('settings.dictionary.reset')}: ${t('card.meta.priority')}`,
			) as { render?: (setting: unknown) => void } | undefined;
		expect(definition?.render).toBeDefined();
		const controlEl = document.createElement('div');
		definition?.render?.({
			setClass: () => undefined,
			controlEl,
			addText: () => undefined,
		});
		(controlEl.querySelector('button') as HTMLButtonElement).click();
		// Подтверждение сброса (UX T040): без него настройки не меняются.
		expect(plugin.settings.priorities).toEqual([{ id: 'custom', score: 3 }]);
		(document.querySelector('.task-matrix-modal-submit') as HTMLButtonElement).click();
		await wait();

		expect(plugin.settings.priorities).toEqual([...DEFAULT_PRIORITIES]);
	});
});
