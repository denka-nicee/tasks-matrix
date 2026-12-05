import { afterEach, describe, expect, it, vi } from 'vitest';
import { App, Notice, TFile } from 'obsidian';
import * as obsidian from 'obsidian';

vi.mock('../../src/data/write-note.js', () => ({
	writeNote: vi.fn(),
}));
vi.mock('../../src/data/write-list.js', () => ({
	writeListItem: vi.fn(),
}));

import { writeNote } from '../../src/data/write-note.js';
import { writeListItem } from '../../src/data/write-list.js';
import { renderCompletedTab } from '../../src/view/completed-tab.js';
import { setLocale } from '../../src/i18n/index.js';
import type { Task } from '../../src/model/types.js';

setLocale('en');

const mockedWriteNote = writeNote as any;
const mockedWriteListItem = writeListItem as any;

interface MockVault {
	abstractFileByPath: Map<string, unknown>;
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

function createHarness(): App {
	const app = new App();
	const vault = asMockVault(app.vault);
	vault.abstractFileByPath.set('Tasks/Work/A.md', file('Tasks/Work/A.md'));
	vault.abstractFileByPath.set('Tasks/List.md', file('Tasks/List.md'));
	vi.spyOn(obsidian, 'Notice').mockImplementation(class NoticeMock {} as any);
	return app;
}

describe('completed-tab — «Вернуть в работу» (хэппи-путь: todo + очистка completed)', () => {
	afterEach(() => {
		mockedWriteNote.mockClear();
		mockedWriteListItem.mockClear();
		vi.restoreAllMocks();
	});

	it('заметка (source=note): writeNote со статусом todo, completed очищается, Notice не показывается', async () => {
		const app = createHarness();
		const container = document.createElement('div');
		const task = baseTask({
			id: 'note:Tasks/Work/A.md',
			filePath: 'Tasks/Work/A.md',
			source: 'note',
			displayTitle: 'To return',
			status: 'done',
			completed: '2026-12-01',
		});

		renderCompletedTab(container, app, [task], {
			showQuadrants: false,
			groupByDomain: false,
			activeTab: 'completed',
			manualOrder: true,
		});

		const checkbox = container.querySelector('[data-action="toggle"]') as HTMLInputElement;
		expect(checkbox).not.toBeNull();
		checkbox.dispatchEvent(new Event('change', { bubbles: true }));

		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(mockedWriteNote).toHaveBeenCalledTimes(1);
		expect(mockedWriteNote).toHaveBeenCalledWith(
			app,
			expect.objectContaining({ path: 'Tasks/Work/A.md' }),
			{ status: 'todo' },
		);
		expect(mockedWriteListItem).not.toHaveBeenCalled();
		expect(obsidian.Notice).not.toHaveBeenCalled();
	});

	it('список (source=list): writeListItem со статусом todo, completed удаляется, Notice не показывается', async () => {
		const app = createHarness();
		const container = document.createElement('div');
		const task = baseTask({
			id: 'list:Tasks/List.md#1',
			filePath: 'Tasks/List.md',
			source: 'list',
			line: 3,
			displayTitle: 'To return',
			status: 'done',
			completed: '2026-12-02',
		});

		renderCompletedTab(container, app, [task], {
			showQuadrants: false,
			groupByDomain: false,
			activeTab: 'completed',
			manualOrder: true,
		});

		const checkbox = container.querySelector('[data-action="toggle"]') as HTMLInputElement;
		expect(checkbox).not.toBeNull();
		checkbox.dispatchEvent(new Event('change', { bubbles: true }));

		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(mockedWriteListItem).toHaveBeenCalledTimes(1);
		expect(mockedWriteListItem).toHaveBeenCalledWith(
			app,
			expect.objectContaining({ path: 'Tasks/List.md' }),
			3,
			{ status: 'todo' },
		);
		expect(mockedWriteNote).not.toHaveBeenCalled();
		expect(obsidian.Notice).not.toHaveBeenCalled();
	});
});
