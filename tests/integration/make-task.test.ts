import { describe, expect, it, vi, type Mock } from 'vitest';
import { App, Notice, TFile, type TAbstractFile } from 'obsidian';
import * as obsidian from 'obsidian';
import { makeTask } from '../../src/commands/make-task.js';
import type { TaskMatrixSettings } from '../../src/model/types.js';

interface MockVault {
	abstractFileByPath: Map<string, TAbstractFile>;
}

function asMockVault(vault: App['vault']): MockVault {
	return vault as unknown as MockVault;
}

const TFileCtor = TFile as unknown as { new (path: string): TFile };
function file(path: string): TFile {
	return new TFileCtor(path);
}

interface MockWorkspace {
	getActiveFile: () => TFile | null;
}

type FileManagerMock = {
	processFrontMatter: (
		file: TFile,
		callback: (fm: Record<string, unknown>) => unknown,
	) => Promise<unknown>;
	renameFile: (file: TFile, newPath: string) => Promise<void>;
};

let lastWrittenFile: TFile | undefined;
let frontmatters: Map<string, Record<string, unknown>>;
let processFrontMatter: Mock<
	(file: TFile, callback: (fm: Record<string, unknown>) => unknown) => Promise<unknown>
>;
let renameFile: Mock<(file: TFile, newPath: string) => Promise<void>>;
let notice: ReturnType<typeof vi.fn>;
let invalidateFile: Mock<(path: string) => void>;
let refresh: Mock<() => void>;

function writtenFrontmatter(path: string): Record<string, unknown> {
	return frontmatters.get(path) ?? {};
}

function createHarness(
	activePath: string | null,
	seed?: Record<string, unknown>,
): App {
	const app = new App();
	const vault = asMockVault(app.vault);
	frontmatters = new Map();
	lastWrittenFile = undefined;
	invalidateFile = vi.fn();
	refresh = vi.fn();

	if (activePath && seed) {
		frontmatters.set(activePath, { ...seed });
		vault.abstractFileByPath.set(activePath, file(activePath));
		app.metadataCache.getCache = (p: string) => {
			const data = frontmatters.get(p);
			return data ? { frontmatter: data } : null;
		};
	}

	processFrontMatter = vi.fn(
		async (_file: TFile, callback: (fm: Record<string, unknown>) => unknown) => {
			lastWrittenFile = _file;
			const fm = { ...(frontmatters.get(_file.path) ?? {}) };
			const result = callback(fm);
			frontmatters.set(
				_file.path,
				(result as Record<string, unknown> | undefined) ?? fm,
			);
		},
	);

	// Реальный Obsidian обновляет TFile.path при rename; мок — нет,
	// поэтому renameFile здесь не перемещает файл по карте хранилища.
	renameFile = vi.fn(async (_file: TFile, _newPath: string): Promise<void> => {
		// no-op
	});

	notice = vi.spyOn(obsidian, 'Notice');
	notice.mockImplementation(class NoticeMock {});

	const host = app as unknown as {
		fileManager: FileManagerMock;
		workspace: MockWorkspace;
	};
	host.fileManager = { processFrontMatter, renameFile };
	host.workspace.getActiveFile = () => (activePath ? file(activePath) : null);

	return app;
}

function settings(tasksRoot = 'Tasks'): TaskMatrixSettings {
	return { tasksRoot } as unknown as TaskMatrixSettings;
}

function opts() {
	return { invalidateFile, refresh };
}

describe('makeTask — «Сделать задачей» (§7.10, FR-18)', () => {
	it('конвертация без потери тела: type: task на месте, без переноса, инвалидация + refresh', async () => {
		const app = createHarness('Tasks/Note.md', {
			priority: 'low',
			status: 'todo',
		});

		await makeTask(app, settings(), {
			domain: 'inbox',
			...opts(),
		});

		expect(processFrontMatter).toHaveBeenCalledTimes(1);
		expect(lastWrittenFile?.path).toBe('Tasks/Note.md');
		expect(writtenFrontmatter('Tasks/Note.md')).toEqual({
			priority: 'low',
			status: 'todo',
			type: 'task',
		});
		expect(renameFile).not.toHaveBeenCalled();
		expect(invalidateFile).toHaveBeenCalledTimes(1);
		expect(invalidateFile).toHaveBeenCalledWith('Tasks/Note.md');
		expect(refresh).toHaveBeenCalledTimes(1);
		expect(notice).not.toHaveBeenCalled();
	});

	it('отказ для type: list: Notice, без записи и без переноса', async () => {
		const app = createHarness('Tasks/List.md', { type: 'list', weight: 3 });

		await makeTask(app, settings(), { domain: 'Work', ...opts() });

		expect(notice).toHaveBeenCalledTimes(1);
		expect(processFrontMatter).not.toHaveBeenCalled();
		expect(renameFile).not.toHaveBeenCalled();
		expect(invalidateFile).not.toHaveBeenCalled();
		expect(refresh).not.toHaveBeenCalled();
	});

	it('type: list вне корня — отказ без переноса (отказ приоритетнее перемещения)', async () => {
		const app = createHarness('Outside/List.md', { type: 'list', weight: 3 });

		await makeTask(app, settings(), { domain: 'Work', ...opts() });

		expect(notice).toHaveBeenCalledTimes(1);
		expect(processFrontMatter).not.toHaveBeenCalled();
		expect(renameFile).not.toHaveBeenCalled();
		expect(invalidateFile).not.toHaveBeenCalled();
		expect(refresh).not.toHaveBeenCalled();
	});

	it('перенос файла извне корня внутрь в папку домена', async () => {
		const app = createHarness('Outside/Note.md', { priority: 'low' });

		await makeTask(app, settings(), {
			domain: 'Work',
			...opts(),
		});

		expect(renameFile).toHaveBeenCalledTimes(1);
		expect(renameFile).toHaveBeenCalledWith(
			file('Outside/Note.md'),
			'Tasks/Work/Note.md',
		);
		expect(processFrontMatter).toHaveBeenCalledTimes(1);
		expect(lastWrittenFile?.path).toBe('Outside/Note.md');
		expect(writtenFrontmatter('Outside/Note.md')).toEqual({
			priority: 'low',
			status: 'todo',
			type: 'task',
		});
		expect(invalidateFile).toHaveBeenCalledTimes(1);
		expect(refresh).toHaveBeenCalledTimes(1);
		expect(notice).not.toHaveBeenCalled();
	});

	it('уже type: task: запись идемпотентна, без переноса, инвалидация + refresh', async () => {
		const app = createHarness('Tasks/Work/Note.md', {
			type: 'task',
			priority: 'high',
		});

		await makeTask(app, settings(), { domain: 'Work', ...opts() });

		expect(processFrontMatter).toHaveBeenCalledTimes(1);
		expect(writtenFrontmatter('Tasks/Work/Note.md')).toEqual({
			type: 'task',
			priority: 'high',
			status: 'todo',
		});
		expect(renameFile).not.toHaveBeenCalled();
		expect(invalidateFile).toHaveBeenCalledWith('Tasks/Work/Note.md');
		expect(refresh).toHaveBeenCalledTimes(1);
		expect(notice).not.toHaveBeenCalled();
	});

	it('перенос в подпапку домена только когда опция включена', async () => {
		const app = createHarness('Tasks/Note.md', {});

		// по умолчанию выключено — без переноса
		await makeTask(app, settings(), { domain: 'Work', ...opts() });
		expect(renameFile).not.toHaveBeenCalled();

		// опция включена — переносим в Tasks/Work/Note.md
		const app2 = createHarness('Tasks/Note.md', {});
		await makeTask(app2, settings(), {
			domain: 'Work',
			moveIntoDomain: true,
			...opts(),
		});
		expect(renameFile).toHaveBeenCalledTimes(1);
		expect(renameFile).toHaveBeenCalledWith(
			file('Tasks/Note.md'),
			'Tasks/Work/Note.md',
		);
		expect(processFrontMatter).toHaveBeenCalledTimes(1);
		expect(writtenFrontmatter('Tasks/Note.md')).toEqual({ type: 'task', status: 'todo' });
	});
});
