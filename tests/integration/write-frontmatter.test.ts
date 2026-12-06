import { describe, expect, it, vi, type Mock } from 'vitest';
import { App, Notice, TFile, type TAbstractFile } from 'obsidian';
import * as obsidian from 'obsidian';
import { writeNote } from '../../src/data/write-note.js';
import { today, isoToday } from '../../src/core/dates.js';

interface MockVault {
	abstractFileByPath: Map<string, TAbstractFile>;
}

function asMockVault(vault: App['vault']): MockVault {
	return vault as unknown as MockVault;
}

// конструкторы мока принимают путь; в реальных типах — нет, поэтому приведение
const TFileCtor = TFile as unknown as { new (path: string): TFile };
function file(path: string): TFile {
	return new TFileCtor(path);
}

const now = today(new Date(2026, 11, 5)); // 2026-12-05, фиксировано для тестов
const todayIso = isoToday(now);

type FileManagerMock = {
	processFrontMatter: (
		file: TFile,
		callback: (fm: Record<string, unknown>) => unknown,
	) => Promise<unknown>;
};

let lastWrittenFile: TFile | undefined;
let frontmatters: Map<string, Record<string, unknown>>;
let processFrontMatter: Mock<
	(file: TFile, callback: (fm: Record<string, unknown>) => unknown) => Promise<unknown>
>;
let notice: ReturnType<typeof vi.fn>;

function createHarness(seed?: Record<string, unknown>): App {
	const app = new App();
	const vault = asMockVault(app.vault);
	frontmatters = new Map<string, Record<string, unknown>>();
	lastWrittenFile = undefined;
	if (seed) {
		frontmatters.set('Tasks/Note.md', { ...seed });
		vault.abstractFileByPath.set('Tasks/Note.md', file('Tasks/Note.md'));
	}
	processFrontMatter = vi.fn(async (_file: TFile, callback: (fm: Record<string, unknown>) => unknown) => {
		lastWrittenFile = _file;
		const fm = { ...(frontmatters.get(_file.path) ?? {}) };
		const result = callback(fm);
		frontmatters.set(_file.path, (result as Record<string, unknown> | undefined) ?? fm);
	});

	notice = vi.spyOn(obsidian, 'Notice');
	notice.mockImplementation(class NoticeMock {});

	(app as unknown as { fileManager: FileManagerMock }).fileManager = {
		processFrontMatter,
	};

	return app;
}

function writtenFrontmatter(): Record<string, unknown> {
	return frontmatters.get('Tasks/Note.md') ?? {};
}

function options(invalidateFile = vi.fn(), refresh = vi.fn()) {
	return { invalidateFile, refresh };
}

describe('writeNote — точечная запись frontmatter заметки (§7.9)', () => {
	it('меняет только переданные ключи, остальные не трогает', async () => {
		const app = createHarness({
			type: 'note',
			priority: 'low',
			status: 'todo',
			subdomain: 'bpms',
			completed: '2026-11-01',
		});

		await writeNote(
			app,
			file('Tasks/Note.md'),
			{ priority: 'high', boost: 0 },
			options(),
		);

		expect(lastWrittenFile?.path).toBe('Tasks/Note.md');
		expect(processFrontMatter).toHaveBeenCalledTimes(1);
		expect(writtenFrontmatter()).toEqual({
			type: 'note',
			priority: 'high',
			status: 'todo',
			subdomain: 'bpms',
			completed: '2026-11-01',
			boost: 0,
		});
		expect(notice).not.toHaveBeenCalled();
	});

	it('пустое/undefined значение удаляет ключ', async () => {
		const app = createHarness({
			type: 'note',
			priority: 'low',
			subdomain: 'bpms',
			description: 'старое описание',
		});

		await writeNote(
			app,
			file('Tasks/Note.md'),
			{ priority: '', subdomain: undefined, description: '' },
			options(),
		);

		const fm = writtenFrontmatter();
		expect(fm.priority).toBeUndefined();
		expect(fm.subdomain).toBeUndefined();
		expect(fm.description).toBeUndefined();
		expect(fm.type).toBe('note');
	});

	it('type: task записывается при создании/конвертации; domain не попадает в frontmatter', async () => {
		const app = createHarness({ type: 'note', priority: 'low' });

		await writeNote(
			app,
			file('Tasks/Note.md'),
			{ type: 'task', domain: 'Work' },
			options(),
		);

		const fm = writtenFrontmatter();
		expect(fm.type).toBe('task');
		expect(fm.domain).toBeUndefined(); // домен — по пути файла (§7.2), не поле frontmatter
		expect(fm.priority).toBe('low');
	});

	it('статус done/canceled ставит сегодняшнюю ISO в completed; todo/doing удаляет completed', async () => {
		// без completed → сегодня
		let app = createHarness({ type: 'task', status: 'todo' });
		await writeNote(app, file('Tasks/Note.md'), { status: 'done' }, options());
		expect(writtenFrontmatter().status).toBe('done');
		expect(writtenFrontmatter().completed).toBe(isoToday(today()));

		// canceled → сегодня
		app = createHarness({ type: 'task', status: 'todo' });
		await writeNote(app, file('Tasks/Note.md'), { status: 'canceled' }, options());
		expect(writtenFrontmatter().completed).toBe(isoToday(today()));

		// существующая дата не перезаписывается, если не передана явно
		app = createHarness({ type: 'task', status: 'todo', completed: '2026-11-01' });
		await writeNote(app, file('Tasks/Note.md'), { status: 'done' }, options());
		expect(writtenFrontmatter().completed).toBe('2026-11-01');

		// явно переданная дата записывается
		app = createHarness({ type: 'task', status: 'todo' });
		await writeNote(app, file('Tasks/Note.md'), { status: 'done', completed: '2026-12-20' }, options());
		expect(writtenFrontmatter().completed).toBe('2026-12-20');

		// todo/doing → completed удаляется
		app = createHarness({ type: 'task', status: 'done', completed: '2026-11-01' });
		await writeNote(app, file('Tasks/Note.md'), { status: 'todo' }, options());
		expect(writtenFrontmatter().completed).toBeUndefined();
		app = createHarness({ type: 'task', status: 'done', completed: '2026-11-01' });
		await writeNote(app, file('Tasks/Note.md'), { status: 'doing' }, options());
		expect(writtenFrontmatter().completed).toBeUndefined();
	});

	it('после записи инвалидируется кэш файла и вызывается refresh', async () => {
		const app = createHarness({ type: 'note' });
		const { invalidateFile, refresh } = options();

		await writeNote(app, file('Tasks/Note.md'), { priority: 'high' }, {
			invalidateFile,
			refresh,
		});

		expect(invalidateFile).toHaveBeenCalledTimes(1);
		expect(invalidateFile).toHaveBeenCalledWith('Tasks/Note.md');
		expect(refresh).toHaveBeenCalledTimes(1);
		expect(notice).not.toHaveBeenCalled();
	});

	it('конфликт: файла не существует — ничего не писать, Notice, инвалидация кэша', async () => {
		const app = createHarness(); // без файла в хранилище
		const { invalidateFile, refresh } = options();

		await writeNote(app, file('Tasks/Gone.md'), { status: 'done' }, {
			invalidateFile,
			refresh,
		});

		expect(processFrontMatter).not.toHaveBeenCalled();
		expect(lastWrittenFile).toBeUndefined();
		expect(notice).toHaveBeenCalledTimes(1);
		expect(String(notice.mock.calls[0]?.[0])).toContain('Gone');
		expect(invalidateFile).toHaveBeenCalledTimes(1);
		expect(invalidateFile).toHaveBeenCalledWith('Tasks/Gone.md');
		expect(refresh).not.toHaveBeenCalled();
	});

	it('конфликт не ломает i18n: Notice вызван с локализованным сообщением', async () => {
		const app = createHarness();
		await writeNote(app, file('Tasks/Gone.md'), { priority: 'high' }, options());
		const message = String(notice.mock.calls[0]?.[0]);
		expect(message).toBe('File "Gone" changed externally; changes discarded.');
	});
});
