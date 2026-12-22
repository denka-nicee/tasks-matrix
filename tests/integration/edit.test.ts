import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { App, Notice, TFile, type TAbstractFile } from 'obsidian';
import * as obsidian from 'obsidian';

import { applyTaskEdit, renderEditForm } from '../../src/ui/edit-form.js';
import { openFieldReference } from '../../src/commands/open-field-reference.js';
import { insertProperties } from '../../src/commands/insert-properties.js';
import { setLocale } from '../../src/i18n/index.js';
import type { Task, TaskMatrixSettings } from '../../src/model/types.js';

interface MockVault {
	abstractFileByPath: Map<string, TAbstractFile>;
	read: (file: TFile | string) => Promise<string>;
	modify: (file: TFile, data: string) => Promise<void>;
	create: (path: string, data: string) => Promise<TFile>;
}

const TFileCtor = TFile as unknown as { new (path: string): TFile };
function file(path: string): TFile {
	return new TFileCtor(path);
}

function asMockVault(vault: App['vault']): MockVault {
	return vault as unknown as MockVault;
}

function makeTask(overrides: Partial<Task> = {}): Task {
	return {
		id: 'note:Tasks/Work/Old.md',
		source: 'note',
		filePath: 'Tasks/Work/Old.md',
		title: 'Old',
		displayTitle: 'Old',
		domain: 'Work',
		listWeight: 0,
		status: 'todo',
		quadrant: 'q4',
		quadrantSource: 'auto',
		subtasks: { total: 0, done: 0 },
		order: 0,
		...overrides,
	};
}

function makeSettings(
	overrides: Partial<TaskMatrixSettings> = {},
): TaskMatrixSettings {
	return {
		tasksRoot: 'Tasks',
		locale: 'en',
		defaultFormat: 'note',
		priorities: [
			{ id: 'high', score: 20, label: 'high' },
			{ id: 'low', score: 5, label: 'low' },
		],
		efforts: [{ id: '30m', hours: 0.5, label: '30m' }],
		energies: [{ id: 'medium', value: 0.5, label: 'medium' }],
		...overrides,
	} as unknown as TaskMatrixSettings;
}

let notice: ReturnType<typeof vi.fn>;

beforeEach(() => {
	setLocale('en');
	notice = vi.spyOn(obsidian, 'Notice');
	notice.mockImplementation(class NoticeMock {});
});

/* ------------------------------------------------------------------ */
/* Note editing                                                       */
/* ------------------------------------------------------------------ */

interface NoteHarness {
	app: App;
	frontmatters: Map<string, Record<string, unknown>>;
	processFrontMatter: Mock;
	renameFile: Mock;
	invalidateFile: Mock<() => void>;
	refresh: Mock<() => void>;
}

function createNoteHarness(
	path: string,
	seed: Record<string, unknown>,
): NoteHarness {
	const app = new App();
	const vault = asMockVault(app.vault);
	const frontmatters = new Map<string, Record<string, unknown>>();
	frontmatters.set(path, { ...seed });
	vault.abstractFileByPath.set(path, file(path));

	const processFrontMatter = vi.fn(
		async (target: TFile, callback: (fm: Record<string, unknown>) => unknown) => {
			const fm = { ...(frontmatters.get(target.path) ?? {}) };
			callback(fm);
			frontmatters.set(target.path, fm);
		},
	);
	const renameFile = vi.fn(async (_file: TFile, _newPath: string) => {
		// no-op: в реальном Obsidian `renameFile` обновляет путь объекта
	});
	const invalidateFile = vi.fn();
	const refresh = vi.fn();

	const host = app as unknown as {
		fileManager: { processFrontMatter: Mock; renameFile: Mock };
	};
	host.fileManager = { processFrontMatter, renameFile };

	return { app, frontmatters, processFrontMatter, renameFile, invalidateFile, refresh };
}

describe('edit-form — правка заметки не меняет формат (§7.10, FR-17)', () => {
	it('пишет только целевые поля, сохраняет type и не добавляет format', async () => {
		const h = createNoteHarness('Tasks/Work/Old.md', {
			type: 'task',
			priority: 'low',
			status: 'todo',
			link: 'https://old.example',
		});
		const task = makeTask();

		const written = await applyTaskEdit(
			h.app,
			task,
			{
				title: 'Old',
				priority: 'high',
				due: '2026-12-20',
				status: 'todo',
			},
			{ invalidateFile: h.invalidateFile, refresh: h.refresh },
		);

		expect(written).toBe(true);
		expect(h.processFrontMatter).toHaveBeenCalledTimes(1);
		const fm = h.frontmatters.get('Tasks/Work/Old.md') ?? {};
		expect(fm.type).toBe('task');
		expect(fm).not.toHaveProperty('format');
		expect(fm.priority).toBe('high');
		expect(fm.due).toBe('2026-12-20');
		// Поле, которого не было в правке, не трогается.
		expect(fm.link).toBe('https://old.example');
		expect(h.renameFile).not.toHaveBeenCalled();
		expect(h.invalidateFile).toHaveBeenCalledWith('Tasks/Work/Old.md');
		expect(h.refresh).toHaveBeenCalledTimes(1);
		expect(notice).not.toHaveBeenCalled();
	});

	it('смена названия заметки переименовывает файл в той же папке', async () => {
		const h = createNoteHarness('Tasks/Work/Old.md', { type: 'task' });
		const task = makeTask();

		const written = await applyTaskEdit(h.app, task, { title: 'New title' });

		expect(written).toBe(true);
		expect(h.renameFile).toHaveBeenCalledTimes(1);
		const [renamedFile, newPath] = h.renameFile.mock.calls[0] as [TFile, string];
		expect(renamedFile.path).toBe('Tasks/Work/Old.md');
		expect(newPath).toBe('Tasks/Work/New title.md');
	});

	it('имя переименовываемого файла санитизируется', async () => {
		const h = createNoteHarness('Tasks/Work/Old.md', { type: 'task' });
		const task = makeTask();

		await applyTaskEdit(h.app, task, { title: 'Ne/w:name?' });

		expect(h.renameFile.mock.calls[0]?.[1]).toBe('Tasks/Work/Ne-w-name-.md');
	});

	it('конфликт: файла нет — без записи, Notice, инвалидация', async () => {
		const app = new App();
		const host = app as unknown as {
			fileManager: { processFrontMatter: Mock; renameFile: Mock };
		};
		host.fileManager = {
			processFrontMatter: vi.fn(),
			renameFile: vi.fn(),
		};
		const invalidateFile = vi.fn();

		const written = await applyTaskEdit(
			app,
			makeTask(),
			{ title: 'New' },
			{ invalidateFile },
		);

		expect(written).toBe(false);
		expect(host.fileManager.processFrontMatter).not.toHaveBeenCalled();
		expect(host.fileManager.renameFile).not.toHaveBeenCalled();
		expect(invalidateFile).toHaveBeenCalledWith('Tasks/Work/Old.md');
		expect(notice).toHaveBeenCalledTimes(1);
	});
});

/* ------------------------------------------------------------------ */
/* Edit form prefill / rename regression (D1)                         */
/* ------------------------------------------------------------------ */

describe('edit-form — поле «Название» для заметки = имя файла (§7.10, D1)', () => {
	function renderNoteForm(
		h: NoteHarness,
		task: Task,
	): { container: HTMLElement; submit: () => Promise<void> } {
		const container = document.createElement('div');
		const controller = renderEditForm(container, {
			app: h.app,
			settings: makeSettings(),
			task,
			invalidateFile: h.invalidateFile,
			refresh: h.refresh,
		});
		return {
			container,
			submit: async () => {
				await controller.submit();
			},
		};
	}

	it('заметка с link: сохранение без правок не переименовывает файл', async () => {
		const h = createNoteHarness('Tasks/Work/My Task.md', {
			type: 'task',
			link: 'Some Page',
		});
		const task = makeTask({
			id: 'note:Tasks/Work/My Task.md',
			filePath: 'Tasks/Work/My Task.md',
			title: 'My Task',
			displayTitle: 'Some Page',
			linkTarget: 'Some Page',
		});

		const form = renderNoteForm(h, task);
		const titleInput = form.container.querySelector(
			'.task-matrix-edit-title-input',
		) as HTMLInputElement | null;
		expect(titleInput?.value).toBe('My Task');

		await form.submit();

		expect(h.renameFile).not.toHaveBeenCalled();
		expect(h.processFrontMatter).toHaveBeenCalledTimes(1);
	});

	it('реальное изменение названия переименовывает файл', async () => {
		const h = createNoteHarness('Tasks/Work/My Task.md', {
			type: 'task',
			link: 'Some Page',
		});
		const task = makeTask({
			id: 'note:Tasks/Work/My Task.md',
			filePath: 'Tasks/Work/My Task.md',
			title: 'My Task',
			displayTitle: 'Some Page',
			linkTarget: 'Some Page',
		});

		const form = renderNoteForm(h, task);
		const titleInput = form.container.querySelector(
			'.task-matrix-edit-title-input',
		) as HTMLInputElement;
		titleInput.value = 'Renamed';

		await form.submit();

		expect(h.renameFile).toHaveBeenCalledTimes(1);
		expect(h.renameFile.mock.calls[0]?.[1]).toBe('Tasks/Work/Renamed.md');
	});
});

/* ------------------------------------------------------------------ */
/* List editing                                                       */
/* ------------------------------------------------------------------ */

interface ListHarness {
	app: App;
	body: () => string;
	modify: Mock;
	invalidateFile: Mock<() => void>;
	refresh: Mock<() => void>;
}

function createListHarness(path: string, initialBody: string): ListHarness {
	const app = new App();
	const vault = asMockVault(app.vault);
	let currentBody = initialBody;
	vault.abstractFileByPath.set(path, file(path));
	vault.read = async () => currentBody;
	const modify = vi.fn(async (_file: TFile, data: string) => {
		currentBody = data;
	});
	vault.modify = modify;
	const invalidateFile = vi.fn();
	const refresh = vi.fn();
	return { app, body: () => currentBody, modify, invalidateFile, refresh };
}

describe('edit-form — правка пункта списка с проверкой конфликта (§7.10, FR-17)', () => {
	function listTask(overrides: Partial<Task> = {}): Task {
		return makeTask({
			id: 'list:Tasks/List.md#tm-11111111',
			source: 'list',
			filePath: 'Tasks/List.md',
			line: 0,
			itemId: 'tm-11111111',
			title: 'Read book',
			displayTitle: 'Read book',
			domain: 'inbox',
			...overrides,
		});
	}

	it('меняет текст пункта и параметры, сохраняя id и остальные строки', async () => {
		const h = createListHarness(
			'Tasks/List.md',
			'- [ ] Read book\n  - Id: tm-11111111\n  - Priority: low\n- [ ] Other\n',
		);

		const written = await applyTaskEdit(
			h.app,
			listTask(),
			{ title: 'Read novel', priority: 'high', status: 'todo' },
			{ invalidateFile: h.invalidateFile, refresh: h.refresh },
		);

		expect(written).toBe(true);
		expect(h.body()).toBe(
			'- [ ] Read novel\n  - Id: tm-11111111\n  - Priority: high\n- [ ] Other\n',
		);
		expect(h.invalidateFile).toHaveBeenCalledWith('Tasks/List.md');
		expect(h.refresh).toHaveBeenCalledTimes(1);
		expect(notice).not.toHaveBeenCalled();
	});

	it('сохраняет wiki-ссылку, меняя только её псевдоним', async () => {
		const h = createListHarness(
			'Tasks/List.md',
			'- [ ] [[Atomic Habits|Read book]]\n  - Id: tm-11111111\n',
		);

		await applyTaskEdit(
			h.app,
			listTask({ title: '', displayTitle: 'Read book' }),
			{ title: 'Read novel' },
		);

		expect(h.body()).toContain('- [ ] [[Atomic Habits|Read novel]]');
	});

	it('конфликт: заголовок пункта изменился — без записи, Notice, инвалидация', async () => {
		const h = createListHarness(
			'Tasks/List.md',
			'- [ ] Someone else\n  - Id: tm-11111111\n',
		);

		const written = await applyTaskEdit(
			h.app,
			listTask(),
			{ title: 'Read novel', priority: 'high' },
			{ invalidateFile: h.invalidateFile, refresh: h.refresh },
		);

		expect(written).toBe(false);
		expect(h.modify).not.toHaveBeenCalled();
		expect(h.invalidateFile).toHaveBeenCalledWith('Tasks/List.md');
		expect(h.refresh).not.toHaveBeenCalled();
		expect(notice).toHaveBeenCalledTimes(1);
	});
});

/* ------------------------------------------------------------------ */
/* Field reference                                                    */
/* ------------------------------------------------------------------ */

describe('open-field-reference — справочник полей (§7.10, FR-19)', () => {
	it('создаёт файл в корне задач, если его нет', async () => {
		const app = new App();
		const vault = asMockVault(app.vault);
		let createdPath: string | undefined;
		let createdContent: string | undefined;
		vault.create = async (path: string, data: string) => {
			createdPath = path;
			createdContent = data;
			return file(path);
		};
		vault.modify = async () => {
			throw new Error('modify must not be called');
		};

		await openFieldReference(app, makeSettings());

		expect(createdPath).toBe('Tasks/_Auto Eisenhower Matrix Fields.md');
		expect(createdContent).toContain('# Auto Eisenhower Matrix field reference');
		expect(createdContent).toContain('| Key | Label (EN) | Label (RU) |');
		expect(createdContent).toContain('| priority |');
		expect(createdContent).toContain('Priority /');
		// EN-таблица — английские допустимые значения (§7.10).
		expect(createdContent).toContain('number');
		expect(createdContent).toContain('text');
		expect(createdContent).toContain('reserved');
		expect(createdContent).not.toContain('\u0447\u0438\u0441\u043b\u043e');
		expect(createdContent).not.toContain('\u0442\u0435\u043a\u0441\u0442');
		expect(createdContent).not.toContain(
			'\u0437\u0430\u0440\u0435\u0437\u0435\u0440\u0432\u0438\u0440\u043e\u0432\u0430\u043d\u043e',
		);
	});

	it('перезаписывает существующий файл на языке интерфейса', async () => {
		const app = new App();
		const vault = asMockVault(app.vault);
		const path = 'Tasks/_Auto Eisenhower Matrix Fields.md';
		vault.abstractFileByPath.set(path, file(path));
		let modifiedPath: string | undefined;
		let modifiedContent: string | undefined;
		vault.modify = async (target: TFile, data: string) => {
			modifiedPath = target.path;
			modifiedContent = data;
		};
		vault.create = async () => {
			throw new Error('create must not be called for an existing file');
		};

		await openFieldReference(app, makeSettings());
		expect(modifiedPath).toBe(path);
		expect(modifiedContent).toContain('# Auto Eisenhower Matrix field reference');
		expect(modifiedContent).not.toContain('old content');

		// Повторная генерация берёт новые значения из настроек и заменяет файл.
		await openFieldReference(
			app,
			makeSettings({ priorities: [{ id: 'urgent', score: 30, label: 'urgent' }] }),
		);
		expect(modifiedContent).toContain('urgent');
		expect(modifiedContent).not.toContain('| priority | high, low |');
	});

	it('русский интерфейс — русский заголовок справочника', async () => {
		setLocale('ru');
		const app = new App();
		const vault = asMockVault(app.vault);
		let createdContent: string | undefined;
		vault.create = async (_path: string, data: string) => {
			createdContent = data;
			return file(_path);
		};

		await openFieldReference(app, makeSettings());

		expect(createdContent).toContain('\u0421\u043f\u0440\u0430\u0432\u043e\u0447\u043d\u0438\u043a');
		// RU-таблица — русские допустимые значения (§7.10).
		expect(createdContent).toContain('\u0447\u0438\u0441\u043b\u043e');
		expect(createdContent).toContain('\u0442\u0435\u043a\u0441\u0442');
		expect(createdContent).toContain(
			'\u0437\u0430\u0440\u0435\u0437\u0435\u0440\u0432\u0438\u0440\u043e\u0432\u0430\u043d\u043e',
		);
	});
});

/* ------------------------------------------------------------------ */
/* Insert properties template                                         */
/* ------------------------------------------------------------------ */

function createTemplateHarness(
	path: string,
	initialBody: string,
	cachedType?: string,
): { app: App; file: TFile; body: () => string; modify: Mock } {
	const app = new App();
	const vault = asMockVault(app.vault);
	const target = file(path);
	vault.abstractFileByPath.set(path, target);
	let currentBody = initialBody;
	vault.read = async () => currentBody;
	const modify = vi.fn(async (_file: TFile, data: string) => {
		currentBody = data;
	});
	vault.modify = modify;
	if (cachedType !== undefined) {
		app.metadataCache.getCache = () => ({ frontmatter: { type: cachedType } });
	}
	return { app, file: target, body: () => currentBody, modify };
}

describe('insert-properties — шаблон свойств (§7.10, FR-20)', () => {
	it('добавляет только отсутствующие ключи и не трогает существующие', async () => {
		const h = createTemplateHarness(
			'Tasks/Work/Note.md',
			'---\ntype: task\npriority: high\n---\n\nBody\n',
			'task',
		);

		await insertProperties(h.app, h.file);

		const body = h.body();
		expect(body).toContain('type: task');
		expect(body).toContain('priority: high');
		expect((body.match(/^type:/gm) ?? []).length).toBe(1);
		expect((body.match(/^priority:/gm) ?? []).length).toBe(1);
		expect(body).toContain('subdomain:');
		expect(body).toContain('due:');
		expect(body).toContain('status:');
		expect(body).toContain('\nBody\n');
		// Без комментариев во frontmatter.
		expect(body.slice(0, body.indexOf('\n---', 4))).not.toContain('#');
		expect(h.modify).toHaveBeenCalledTimes(1);
	});

	it('шаблон списка добавляет type/weight/subdomain, а не ключи заметки', async () => {
		const h = createTemplateHarness(
			'Tasks/List.md',
			'---\ntype: list\n---\n\n- [ ] Item\n',
			'list',
		);

		await insertProperties(h.app, h.file);

		const body = h.body();
		expect(body).toContain('type: list');
		expect(body).toContain('weight:');
		expect(body).toContain('subdomain:');
		expect(body).not.toContain('priority:');
		expect(body).not.toContain('quadrant:');
	});

	it('если все ключи уже есть — файл не меняется', async () => {
		const existing =
			'---\ntype: task\nsubdomain:\npriority: high\ndue:\neffort:\nenergy:\nstatus: todo\ncompleted:\nquadrant:\nboost:\nlink:\n---\n';
		const h = createTemplateHarness('Tasks/Work/Note.md', existing, 'task');

		await insertProperties(h.app, h.file);

		expect(h.modify).not.toHaveBeenCalled();
	});

	it('конфликт: файла нет в хранилище — Notice, без записи', async () => {
		const app = new App();
		const invalidateFile = vi.fn();

		await insertProperties(app, file('Tasks/Gone.md'), { invalidateFile });

		expect(notice).toHaveBeenCalledTimes(1);
		expect(invalidateFile).toHaveBeenCalledWith('Tasks/Gone.md');
	});
});
